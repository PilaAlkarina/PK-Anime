import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { genericOAuth, type GenericOAuthConfig } from "better-auth/plugins/generic-oauth";
import { username } from "better-auth/plugins/username";
import { generateCodeChallenge, validateAuthorizationCode } from "better-auth/oauth2";
import { getDb } from "@/lib/db";
import { consumeInvite, countUsers, inviteFromHeaders, markInviteUsedBy } from "@/lib/account/invites";

const baseURL = process.env.BETTER_AUTH_URL || "http://localhost:3000";
const clientId = process.env.MAL_CLIENT_ID || "";
const clientSecret = process.env.MAL_CLIENT_SECRET || "";

export const MAL_AUTHORIZE_URL = "https://myanimelist.net/v1/oauth2/authorize";
const MAL_TOKEN_URL = "https://myanimelist.net/v1/oauth2/token";
const MAL_USER_URL = "https://api.myanimelist.net/v2/users/@me";

const anilistClientId = process.env.ANILIST_CLIENT_ID || "";
const anilistClientSecret = process.env.ANILIST_CLIENT_SECRET || "";

const myAnimeList: GenericOAuthConfig = {
  providerId: "myanimelist",
  name: "MyAnimeList",
  clientId,
  clientSecret,
  // MAL only accepts PKCE with code_challenge_method=plain, which Better Auth never sends.
  // This local route rewrites the method before redirecting to MAL; see getToken below.
  authorizationUrl: `${baseURL}/api/mal/authorize`,
  tokenUrl: MAL_TOKEN_URL,
  pkce: true,
  // With "plain", MAL compares code_verifier to the challenge verbatim, and the challenge
  // it received is the S256 hash of Better Auth's verifier, so send that hash back.
  async getToken({ code, redirectURI, codeVerifier }) {
    return validateAuthorizationCode({
      code,
      redirectURI,
      codeVerifier: codeVerifier ? await generateCodeChallenge(codeVerifier) : undefined,
      options: { clientId, clientSecret },
      tokenEndpoint: MAL_TOKEN_URL,
    });
  },
  async getUserInfo(tokens) {
    const res = await fetch(MAL_USER_URL, {
      headers: { Authorization: `Bearer ${tokens.accessToken}` },
    });
    if (!res.ok) return null;
    const profile = await res.json();
    saveServiceProfile("myanimelist", String(profile.id), profile.name, profile.picture || null);
    return {
      id: String(profile.id),
      name: profile.name,
      image: profile.picture || undefined,
      // MAL never shares the account email; Better Auth requires one, so use a
      // per-user placeholder on the reserved .invalid TLD
      email: `mal-${profile.id}@myanimelist.invalid`,
      emailVerified: false,
    };
  },
};

// AniList tokens last about a year and come without a refresh token; signing in again renews them
const aniList: GenericOAuthConfig = {
  providerId: "anilist",
  name: "AniList",
  clientId: anilistClientId,
  clientSecret: anilistClientSecret,
  authorizationUrl: "https://anilist.co/api/v2/oauth/authorize",
  tokenUrl: "https://anilist.co/api/v2/oauth/token",
  async getUserInfo(tokens) {
    const res = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${tokens.accessToken}`,
      },
      body: JSON.stringify({ query: "query { Viewer { id name avatar { large } } }" }),
    });
    if (!res.ok) return null;
    const viewer = (await res.json())?.data?.Viewer;
    if (!viewer) return null;
    saveServiceProfile("anilist", String(viewer.id), viewer.name, viewer.avatar?.large || null);
    return {
      id: String(viewer.id),
      name: viewer.name,
      image: viewer.avatar?.large || undefined,
      // AniList doesn't share the email either
      email: `anilist-${viewer.id}@anilist.invalid`,
      emailVerified: false,
    };
  },
};

/** The list account's name and picture, for the account screens (the PK user has its own) */
function saveServiceProfile(providerId: string, accountId: string, name: string, image: string | null) {
  getDb()
    .prepare(
      `INSERT INTO service_profile (provider_id, account_id, name, image) VALUES (?, ?, ?, ?)
       ON CONFLICT (provider_id, account_id) DO UPDATE SET name = excluded.name, image = excluded.image`
    )
    .run(providerId, accountId, name, image);
}

const YEAR = 365 * 24 * 60 * 60;

/** Better Auth wants an email; accounts made with a username get one that can't receive mail */
export const usernameEmail = (name: string) => `${name.toLowerCase()}@pk-anime.invalid`;

/**
 * Better Auth on the server's SQLite file (lib/db.ts). The first account (the owner) is made
 * freely, with a username and password or by signing in with MyAnimeList or AniList; every other
 * one needs an invitation from the owner (lib/account/invites.ts). List services are linked to
 * an account, their tokens stay in the database (refreshed in one place, see
 * lib/account/server.ts), and each device keeps a session that lasts a year from its last visit.
 */
export const auth = betterAuth({
  baseURL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: getDb() as never,
  session: {
    expiresIn: YEAR,
    // Pushed forward at most once a day while the device is in use
    updateAge: 24 * 60 * 60,
  },
  emailAndPassword: { enabled: true, minPasswordLength: 6 },
  account: {
    // With BETTER_AUTH_SECRET, so a copy of the database file doesn't hand out the list tokens
    encryptOAuthTokens: true,
    accountLinking: {
      enabled: true,
      // The services never share the email, and the PK account's own is a placeholder anyway
      trustedProviders: ["myanimelist", "anilist"],
      allowDifferentEmails: true,
      disableImplicitLinking: true,
    },
  },
  databaseHooks: {
    user: {
      create: {
        // The first account freely, then only with an invitation, used up here. Without one,
        // signing in with an unlinked list account fails (back on the page as
        // ?error=unable_to_create_user) instead of making a user
        async before(_user, context) {
          if (countUsers() === 0) return;
          const code = inviteFromHeaders(context?.headers ?? context?.request?.headers);
          return code && consumeInvite(code) ? undefined : false;
        },
        async after(user, context) {
          const code = inviteFromHeaders(context?.headers ?? context?.request?.headers);
          if (code) markInviteUsedBy(code, user.id);
        },
      },
    },
  },
  plugins: [
    // Signing in by username; letters, numbers, dots and underscores, 3 to 30 of them
    username(),
    genericOAuth({
      // AniList only with credentials: an empty client ID makes its sign-in request fail
      config: [myAnimeList, ...(anilistClientId && anilistClientSecret ? [aniList] : [])],
    }),
  ],
});

// Better Auth's tables, created or updated once per process before the first auth call
const globalForAuth = globalThis as unknown as { pkAuthReady?: Promise<void> };

export function authReady(): Promise<void> {
  globalForAuth.pkAuthReady ??= getMigrations(auth.options)
    .then((migrations) => migrations.runMigrations())
    .catch((error) => {
      globalForAuth.pkAuthReady = undefined;
      throw error;
    });
  return globalForAuth.pkAuthReady;
}
