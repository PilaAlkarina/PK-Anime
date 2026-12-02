"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { setFocus } from "@noriginmedia/norigin-spatial-navigation";
import { Activity, ChevronRight, KeyRound, Link2, LogIn, LogOut, Settings, Smartphone, Tv, Unlink, UserPlus, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { accountRequest, linkWith, signInWith, useSignInError } from "@/lib/sign-in";
import { refreshAccount, useAccount, type Account } from "@/lib/library/account";
import { activeProfile, updateProfile } from "@/lib/library/profiles";
import { useIsTv } from "@/components/ui-mode";
import { FocusButton, FocusGroup } from "./focusable";
import { PageFrame, useMounted, useRevealOnFocus } from "./page-frame";
import { ListTransfer } from "./list-transfer";
import { useLinkCountdown, useTvLink } from "./tv-link";
import { ProfilesSection } from "@/components/profiles";

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-5 pb-2 text-sm font-bold uppercase tracking-widest text-zinc-500 border-b border-white/10 tv:mb-8 tv:pb-3 tv:text-lg">
      {children}
    </h2>
  );
}

const INPUT =
  "h-11 w-full max-w-[20rem] px-4 rounded-full bg-ink-3 border-[1.5px] border-line text-white outline-none focus:border-white";
const SUBMIT = "h-11 px-5 rounded-full bg-white text-black font-bold hover:bg-zinc-200 disabled:opacity-60";

type FormMode = "set" | "change";

/**
 * Web only, signed in. set: the first password, and a username when there's none (an account
 * made with a list service); change: the current password and a new one. Signing in and up have
 * their own pages (/login, /invite/CODE).
 */
function PasswordForm({ mode, needsUsername = false, onDone }: { mode: FormMode; needsUsername?: boolean; onDone: () => void }) {
  const [username, setUsername] = useState("");
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const askUsername = mode === "set" && needsUsername;

  const submit = async () => {
    setBusy(true);
    setError(null);
    const message = await accountRequest("password", { newPassword: password, currentPassword: current, username });
    setBusy(false);
    if (message) return setError(message);
    setPassword("");
    setCurrent("");
    onDone();
  };

  const label = mode === "set" ? "Guardar" : "Cambiar";
  return (
    <form
      className="flex flex-col gap-3 mt-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {askUsername && (
        <input
          aria-label="Usuario"
          placeholder="Usuario (para entrar)"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={username}
          maxLength={30}
          onChange={(e) => setUsername(e.target.value)}
          className={INPUT}
        />
      )}
      {mode === "change" && (
        <input
          type="password"
          aria-label="Contraseña actual"
          placeholder="Contraseña actual"
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          className={INPUT}
        />
      )}
      <div className="flex flex-wrap gap-3">
        <input
          type="password"
          aria-label="Contraseña nueva"
          placeholder="Contraseña nueva"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={INPUT}
        />
        <button type="submit" disabled={busy || !password || (askUsername && !username.trim())} className={SUBMIT}>
          {busy ? "…" : label}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-red-400">
          {error}
        </p>
      )}
    </form>
  );
}

function Avatar({ user }: { user: { name: string; image: string | null } }) {
  return user.image ? (
    <img src={user.image} alt="" className="w-16 h-16 rounded-full object-cover tv:w-24 tv:h-24" />
  ) : (
    <span className="flex items-center justify-center w-16 h-16 rounded-full bg-white/10 text-2xl font-bold tv:w-24 tv:h-24 tv:text-4xl">
      {user.name.charAt(0).toUpperCase()}
    </span>
  );
}

/**
 * Signed out. Web: off to the sign-in page, which also makes the first account; sign-ups come from
 * invitation links. TV: the list services or the linked phone, since typing is slow with a remote.
 */
function SignedOut({ account }: { account: Account }) {
  const isTv = useIsTv();
  const reveal = useRevealOnFocus();
  const [signInError, setSignInError] = useSignInError();

  if (!isTv) {
    return (
      <>
        <p className="max-w-[60rem] text-base leading-relaxed text-zinc-300">
          {account.pk.exists
            ? "Entra en tu cuenta para guardar lo que ves y tenerlo igual en todos tus dispositivos."
            : "Este servidor aún no tiene cuentas. Crea la primera: será la que invite a las demás."}
        </p>
        <Link
          href="/login?next=/account"
          className="inline-flex items-center h-12 mt-6 px-7 rounded-full bg-brand text-black font-black shadow-hard active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
        >
          <LogIn className="w-5 h-5 mr-2" aria-hidden /> {account.pk.exists ? "Entrar" : "Crear la primera cuenta"}
        </Link>
        <p className="mt-4 max-w-[60rem] text-sm text-zinc-500">¿Sin cuenta? Las cuentas son por invitación.</p>
      </>
    );
  }

  return (
    <>
      <p className="max-w-[60rem] text-2xl leading-relaxed text-zinc-300">
        Entra en tu cuenta para guardar lo que ves y tenerlo igual en todos tus dispositivos.
      </p>
      <p className="mt-3 max-w-[60rem] text-xl text-zinc-500">
        Es más cómodo desde el móvil: vincúlalo abajo, entra allí y pasa la sesión a la TV.
      </p>
      {account.pk.exists && account.providers.length > 0 && (
        <FocusGroup className="flex flex-wrap mt-8" onFocusInside={(node) => reveal(node)}>
          {account.providers.map((provider) => (
            <FocusButton
              key={provider.id}
              variant="primary"
              className="mr-4"
              onSelect={async () => {
                setSignInError(null);
                setSignInError(await signInWith(provider.id, "/account"));
              }}
            >
              Entrar con {provider.name} en la TV
            </FocusButton>
          ))}
        </FocusGroup>
      )}
      {signInError && (
        <p role="alert" className="mt-6 max-w-[60rem] text-2xl leading-relaxed text-red-400">
          {signInError}
        </p>
      )}
    </>
  );
}

/** The first account's way to Usuarios: invitations and the other accounts */
function UsersLink() {
  return (
    <Link
      href="/users"
      className="flex items-center gap-4 mt-10 p-4 rounded-2xl bg-zinc-950 border border-zinc-900 hover:bg-zinc-900 max-w-[34rem]"
    >
      <UserPlus className="w-6 h-6 flex-shrink-0 text-zinc-300" aria-hidden />
      <span className="flex flex-col flex-1 min-w-0">
        <span className="font-semibold">Usuarios e invitaciones</span>
        <span className="text-sm text-zinc-400">Invita a alguien, o mira y gestiona las cuentas del servidor</span>
      </span>
      <ChevronRight className="w-5 h-5 text-zinc-500" aria-hidden />
    </Link>
  );
}

const providerName = (account: Account, id: string) => account.providers.find((p) => p.id === id)?.name ?? id;

/** The list services linked to the account, and whether this profile uses the list */
function ListServices({ account }: { account: Account }) {
  const reveal = useRevealOnFocus();
  const [error, setError] = useSignInError();
  const { links, listBroken, listOnOtherProfile } = account.pk;
  const linked = new Set(links.map((l) => l.id));
  const unlinked = account.providers.filter((p) => !linked.has(p.id));
  // The one the library syncs with (lib/account/server.ts listService)
  const list = links.find((l) => l.id === "myanimelist") ?? links[0];
  const listName = list ? providerName(account, list.id) : "";
  const profile = activeProfile();

  const link = async (provider: string) => {
    setError(null);
    setError(await linkWith(provider, "/account"));
  };
  const useOnProfile = (signature: string | null) => {
    updateProfile(profile.id, { account: signature });
    refreshAccount();
  };

  return (
    <div className="mt-8 tv:mt-10">
      <p className="text-[0.95rem] text-zinc-400 tv:text-xl">
        {!list
          ? "Vincula tu lista para que lo que ves se sincronice también con ella."
          : listBroken
            ? `La conexión con ${listName} caducó. Vuelve a vincularla.`
            : listOnOtherProfile
              ? `El perfil ${profile.name} no usa la lista de ${listName} de ${list.name}: lo que se vea aquí se queda en este servidor.`
              : `${listName} de ${list.name}: lo que ves y lo que cambias en tu lista se guarda también allí.`}
      </p>
      <FocusGroup className="flex flex-wrap gap-y-3 mt-5 tv:mt-6" onFocusInside={(node) => reveal(node)}>
        {list && listOnOtherProfile && (
          <FocusButton variant="primary" className="mr-4" onSelect={() => useOnProfile(`${list.id}:${list.name}`)}>
            Usarla en este perfil
          </FocusButton>
        )}
        {list && account.signedIn && profile.id !== "main" && (
          <FocusButton className="mr-4" onSelect={() => useOnProfile(null)}>
            No usarla en este perfil
          </FocusButton>
        )}
        {list && listBroken && (
          <FocusButton variant="primary" className="mr-4" onSelect={() => link(list.id)}>
            Volver a vincular {listName}
          </FocusButton>
        )}
        {unlinked.map((provider) => (
          <FocusButton key={provider.id} className="mr-4" onSelect={() => link(provider.id)}>
            <Link2 className="w-5 h-5 mr-2 tv:w-6 tv:h-6 tv:mr-3" /> Vincular {provider.name}
          </FocusButton>
        ))}
        {links.map((service) => (
          <FocusButton
            key={service.id}
            className="mr-4"
            onSelect={async () => {
              const { error: failed } = await authClient.unlinkAccount({ accountId: service.rowId });
              setError(
                !failed
                  ? null
                  : failed.code === "FAILED_TO_UNLINK_LAST_ACCOUNT"
                    ? "Es la única forma de entrar en la cuenta. Ponle una contraseña antes de desvincularla."
                    : `No se pudo desvincular: ${failed.message || failed.status}.`
              );
              refreshAccount();
            }}
          >
            <Unlink className="w-5 h-5 mr-2 tv:w-6 tv:h-6 tv:mr-3" /> Desvincular {providerName(account, service.id)}
          </FocusButton>
        ))}
      </FocusGroup>
      {error && (
        <p role="alert" className="mt-4 max-w-[60rem] text-base leading-relaxed text-red-400 tv:text-2xl">
          {error}
        </p>
      )}
      {account.signedIn && (
        <div className="mt-8 tv:mt-10">
          <ListTransfer />
        </div>
      )}
    </div>
  );
}

function AccountSection() {
  const account = useAccount();
  const isTv = useIsTv();
  const reveal = useRevealOnFocus();
  const [changingPassword, setChangingPassword] = useState(false);

  if (!account) return <p className="text-lg text-zinc-500 tv:text-2xl">Cargando…</p>;
  if (!account.pk.signedIn || !account.pk.user) return <SignedOut account={account} />;

  const { user, hasPassword, username, isOwner } = account.pk;
  return (
    <div className="flex flex-wrap items-start gap-5 tv:flex-nowrap tv:gap-0">
      <Avatar user={user} />
      <div className="flex-1 min-w-[14rem] tv:ml-8">
        <p className="text-xl font-bold tv:text-3xl">{user.name}</p>
        {username && username.toLowerCase() !== user.name.toLowerCase() && (
          <p className="text-sm text-zinc-500 tv:text-lg">@{username}</p>
        )}
        <p className="mt-1 text-[0.95rem] text-zinc-400 tv:text-xl">
          Tu cuenta en este servidor · el historial, el progreso de cada episodio, Mi lista y los perfiles se
          guardan aquí y se comparten entre tus dispositivos
        </p>
        <FocusGroup className="flex flex-wrap gap-y-3 mt-5 tv:mt-6" onFocusInside={(node) => reveal(node)}>
          <FocusButton className="mr-4" onSelect={() => authClient.signOut().finally(() => refreshAccount())}>
            <LogOut className="w-5 h-5 mr-2 tv:w-6 tv:h-6 tv:mr-3" /> Cerrar sesión
          </FocusButton>
          {!isTv && hasPassword && !changingPassword && (
            <FocusButton className="mr-4" onSelect={() => setChangingPassword(true)}>
              <KeyRound className="w-5 h-5 mr-2" /> Cambiar contraseña
            </FocusButton>
          )}
        </FocusGroup>
        {!isTv && !hasPassword && (
          <>
            <p className="mt-6 text-[0.95rem] text-zinc-400">
              Ponle {username ? "una contraseña" : "un usuario y una contraseña"} para poder entrar sin tu lista.
            </p>
            <PasswordForm mode="set" needsUsername={!username} onDone={() => refreshAccount()} />
          </>
        )}
        {!isTv && hasPassword && changingPassword && <PasswordForm mode="change" onDone={() => setChangingPassword(false)} />}
        <ListServices account={account} />
        {isOwner && !isTv && <UsersLink />}
      </div>
    </div>
  );
}

function PhoneSection() {
  const { state, startLinking, unlink } = useTvLink();
  const reveal = useRevealOnFocus();
  const secondsLeft = useLinkCountdown();

  // The button that started linking disappears, so focus follows to this section's new one
  useEffect(() => {
    if (state.status === "pending") setFocus("account:cancel-link");
    if (state.status === "linked") setFocus("account:unlink");
  }, [state.status]);

  if (state.status === "linked") {
    return (
      <>
        <p className="max-w-[60rem] text-2xl leading-relaxed text-zinc-300">
          Hay un móvil vinculado. Desde él puedes moverte por la biblioteca, controlar el reproductor, escribir en
          la búsqueda e iniciar sesión en la TV con tu cuenta.
        </p>
        <FocusGroup className="mt-8" onFocusInside={(node) => reveal(node)}>
          <FocusButton focusKey="account:unlink" onSelect={unlink}>
            <Unlink className="w-6 h-6 mr-3" /> Desvincular el móvil
          </FocusButton>
        </FocusGroup>
      </>
    );
  }

  if (state.status === "pending" && state.qr) {
    const code = state.code ? `${state.code.slice(0, 3)} ${state.code.slice(3)}` : "";
    return (
      <div className="flex items-start">
        <div
          className="flex-shrink-0 w-[17rem] h-[17rem] p-3 rounded-2xl bg-white [&>svg]:w-full [&>svg]:h-full"
          dangerouslySetInnerHTML={{ __html: state.qr }}
        />
        <div className="ml-10">
          <p className="text-2xl text-zinc-300">Escanea el código con la cámara del móvil.</p>
          <p className="mt-2 text-xl text-zinc-500">
            O abre <span className="text-zinc-300">{state.url?.replace(/\?.*$/, "")}</span> e introduce el código:
          </p>
          <p className="mt-4 text-6xl font-bold tracking-[0.2em]">{code}</p>
          <p className="mt-4 text-lg text-zinc-500">
            Caduca en {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}
          </p>
          <FocusGroup className="mt-6" onFocusInside={(node) => reveal(node)}>
            <FocusButton focusKey="account:cancel-link" onSelect={unlink}>
              Cancelar
            </FocusButton>
          </FocusGroup>
        </div>
      </div>
    );
  }

  return (
    <>
      <p className="max-w-[60rem] text-2xl leading-relaxed text-zinc-300">
        Vincula tu móvil para usarlo como mando y teclado, y para iniciar sesión en la TV sin escribir la contraseña
        con el mando.
      </p>
      <FocusGroup className="mt-8" onFocusInside={(node) => reveal(node)}>
        <FocusButton variant="primary" onSelect={startLinking}>
          <Smartphone className="w-6 h-6 mr-3" /> Vincular un móvil
        </FocusButton>
      </FocusGroup>
    </>
  );
}

/** Web only: Ajustes lives here on phones, and the phone can become the TV's remote */
function WebShortcuts() {
  const links = [
    { href: "/settings", icon: Settings, title: "Ajustes", text: "Audio, idiomas de subtítulos, servidor y formato" },
    { href: "/status", icon: Activity, title: "Estado de los servidores", text: "Comprueba si un servidor de vídeo está caído" },
    { href: "/link", icon: Tv, title: "Usar como mando de la TV", text: "Introduce el código que muestra la TV en Cuenta" },
    { href: "/party", icon: Users, title: "Ver juntos", text: "Únete con el código de otro dispositivo" },
  ];
  return (
    <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-4">
      {links.map(({ href, icon: Icon, title, text }) => (
        <Link key={href} href={href} className="flex items-center gap-4 p-4 rounded-2xl bg-zinc-950 border border-zinc-900 hover:bg-zinc-900">
          <Icon className="w-6 h-6 flex-shrink-0 text-zinc-300" aria-hidden />
          <span className="flex flex-col flex-1 min-w-0">
            <span className="font-semibold">{title}</span>
            <span className="text-sm text-zinc-400">{text}</span>
          </span>
          <ChevronRight className="w-5 h-5 text-zinc-500" aria-hidden />
        </Link>
      ))}
    </div>
  );
}

/** TV: joining a room by code; a room is opened from an anime page's "Ver juntos" */
function PartyEntry() {
  const router = useRouter();
  const reveal = useRevealOnFocus();
  return (
    <>
      <p className="max-w-[60rem] text-2xl text-zinc-300">
        Reproduce un episodio a la vez en varios dispositivos. Crea la sala desde la ficha de un anime, o únete con el
        código que muestra otro.
      </p>
      <FocusGroup className="mt-8" onFocusInside={(node) => reveal(node)}>
        <FocusButton variant="secondary" onSelect={() => router.push("/party")}>
          <Users className="w-6 h-6 mr-3" /> Unirme con un código
        </FocusButton>
      </FocusGroup>
    </>
  );
}

function ProfilesOnPage() {
  const reveal = useRevealOnFocus();
  return <ProfilesSection onReveal={(node) => reveal(node)} />;
}

export function AccountScreen() {
  const mounted = useMounted();
  const account = useAccount();
  const isTv = useIsTv();
  return (
    <PageFrame title={isTv ? "Cuenta" : "Perfil"} ready={mounted && account !== null}>
      {/* Computers: sync and profiles side by side */}
      <div className="lg:grid lg:grid-cols-2 lg:gap-x-12 tv:block">
        <section className="mb-12 tv:mb-16">
          <SectionTitle>Cuenta</SectionTitle>
          <AccountSection />
        </section>
        <section className="mb-12 tv:mb-16">
          <SectionTitle>Perfiles</SectionTitle>
          <ProfilesOnPage />
        </section>
      </div>
      {isTv ? (
        <>
          <section className="mb-16">
            <SectionTitle>Móvil</SectionTitle>
            <PhoneSection />
          </section>
          <section>
            <SectionTitle>Ver juntos</SectionTitle>
            <PartyEntry />
          </section>
        </>
      ) : (
        <section>
          <SectionTitle>Más</SectionTitle>
          <WebShortcuts />
        </section>
      )}
    </PageFrame>
  );
}
