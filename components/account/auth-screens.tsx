"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { Hanko, JapaneseLabel } from "@/components/brand";
import { refreshAccount, useAccount } from "@/lib/library/account";
import { accountRequest, signInWith, useSignInError } from "@/lib/sign-in";
import { cn } from "@/lib/utils";

/**
 * The screens outside the library for the server's accounts: Entrar (/login), making the first
 * account (also /login, while the server has none) and signing up with an invitation
 * (/invite/CODE). A split frame on computers, the brand on the left; one column on phones.
 */

const INPUT =
  "h-12 w-full rounded-full bg-ink-3 border-[1.5px] border-line px-5 text-base text-white outline-none transition-colors focus:border-white";
const PRIMARY =
  "h-[3.25rem] rounded-full bg-brand text-black text-[1.0625rem] font-black shadow-hard transition-transform active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-60";
const SECONDARY =
  "h-12 rounded-full border-[1.5px] border-line text-[0.9375rem] font-bold text-white transition-colors hover:border-white";

function Bullet({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-3.5">
      <span aria-hidden className="mt-2 h-2.5 w-2.5 shrink-0 bg-brand" />
      {children}
    </li>
  );
}

/** Split frame: the brand panel (computers) and the form column */
function AuthFrame({ side, footnote, children }: { side: React.ReactNode; footnote: string; children: React.ReactNode }) {
  return (
    <div lang="es" className="min-h-screen bg-black text-white lg:flex">
      <aside className="relative hidden w-[35rem] shrink-0 flex-col justify-between overflow-hidden border-r border-line bg-ink-2 p-14 lg:flex">
        <div
          aria-hidden
          className="screentone absolute inset-0"
          style={{
            WebkitMaskImage: "linear-gradient(160deg, transparent 35%, #000 100%)",
            maskImage: "linear-gradient(160deg, transparent 35%, #000 100%)",
          }}
        />
        <Link href="/" className="relative flex items-center gap-3 self-start" aria-label="PK Anime, inicio">
          <Hanko decorative className="h-11 w-11 text-lg" />
          <span lang="ja" aria-hidden className="text-[0.9375rem] tracking-[0.3em] text-zinc-400">
            アニメ
          </span>
        </Link>
        <div className="relative flex flex-col gap-6">{side}</div>
        <p className="relative text-[0.8125rem] text-zinc-500">{footnote}</p>
      </aside>
      <main className="flex min-h-screen flex-1 flex-col px-6 py-7 lg:items-center lg:justify-center lg:p-12">
        <Link href="/" className="mb-8 flex items-center gap-2.5 self-start lg:hidden" aria-label="PK Anime, inicio">
          <Hanko decorative className="h-9 w-9 text-sm" />
          <span lang="ja" aria-hidden className="text-[0.8125rem] tracking-[0.3em] text-zinc-400">
            アニメ
          </span>
        </Link>
        <div className="flex w-full max-w-[25rem] flex-1 flex-col gap-6 lg:flex-none">{children}</div>
      </main>
    </div>
  );
}

function Title({ children }: { children: string }) {
  return (
    <h1 className="font-display text-[2.125rem] leading-tight lg:text-[2.5rem]">
      {children}
      <JapaneseLabel title={children} className="inline-block whitespace-nowrap text-[0.875rem]" />
    </h1>
  );
}

function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: React.ReactNode;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-bold text-zinc-300">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="pl-5 text-[0.8125rem] text-zinc-400">
          {hint}
        </p>
      )}
    </div>
  );
}

function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
  hinted = false,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  hinted?: boolean;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative flex">
      <input
        id={id}
        type={shown ? "text" : "password"}
        autoComplete={autoComplete}
        aria-describedby={hinted ? `${id}-hint` : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(INPUT, "pr-14")}
      />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? "Ocultar la contraseña" : "Mostrar la contraseña"}
        aria-pressed={shown}
        className="absolute right-1 top-1 flex h-10 w-10 items-center justify-center rounded-full text-zinc-400 hover:text-white"
      >
        {shown ? <EyeOff className="h-5 w-5" aria-hidden /> : <Eye className="h-5 w-5" aria-hidden />}
      </button>
    </div>
  );
}

function Divider({ children }: { children: string }) {
  return (
    <div className="flex items-center gap-3.5 text-[0.8125rem] text-zinc-500">
      <span className="h-px flex-1 bg-line" />
      {children}
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}

function ErrorText({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <p role="alert" className="text-[0.9375rem] leading-relaxed text-red-400">
      {children}
    </p>
  );
}

/** MyAnimeList / AniList buttons; `before` runs first (an invitation's cookie) */
function ServiceButtons({
  providers,
  callbackURL,
  errorURL,
  before,
  onError,
}: {
  providers: { id: string; name: string }[];
  callbackURL: string;
  errorURL: string;
  before?: () => Promise<string | null>;
  onError: (message: string | null) => void;
}) {
  if (providers.length === 0) return null;
  return (
    <div className={cn("grid gap-3", providers.length > 1 && "grid-cols-2")}>
      {providers.map((provider) => (
        <button
          key={provider.id}
          type="button"
          className={SECONDARY}
          onClick={async () => {
            onError(null);
            const failed = before ? await before() : null;
            if (failed) return onError(failed);
            onError(await signInWith(provider.id, callbackURL, errorURL));
          }}
        >
          {provider.name}
        </button>
      ))}
    </div>
  );
}

/** Username, optional name and password; `invite` unless it's the server's first account */
function SignUpForm({ invite, onDone }: { invite?: string; onDone: () => void }) {
  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="flex flex-col gap-[1.125rem]"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const failed = await accountRequest("register", { username, name, password, invite: invite ?? "" });
        setBusy(false);
        if (failed) return setError(failed);
        onDone();
      }}
    >
      <Field id="username" label="Usuario" hint="Con él entrarás. Letras, números, puntos o guiones bajos.">
        <input
          id="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={30}
          aria-describedby="username-hint"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          className={INPUT}
        />
      </Field>
      <Field
        id="name"
        label={
          <>
            Cómo te llamamos <span className="font-normal text-zinc-400">(opcional)</span>
          </>
        }
      >
        <input id="name" autoComplete="nickname" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} className={INPUT} />
      </Field>
      <Field id="password" label="Contraseña" hint="Al menos 6 caracteres.">
        <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="new-password" hinted />
      </Field>
      <ErrorText>{error}</ErrorText>
      <button type="submit" disabled={busy || !username.trim() || !password} className={cn(PRIMARY, "mt-1.5")}>
        {busy ? "Creando…" : invite ? "Crear mi cuenta" : "Crear la cuenta"}
      </button>
    </form>
  );
}

/** /login: sign in, or make the first account while the server has none */
export function LoginScreen({ next }: { next: string }) {
  const account = useAccount();
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serviceError, setServiceError] = useSignInError();

  const signedIn = !!account?.pk.signedIn;
  useEffect(() => {
    if (signedIn) router.replace(next);
  }, [signedIn, next, router]);

  const providers = account?.providers ?? [];
  const loginUrl = `/login${next === "/" ? "" : `?next=${encodeURIComponent(next)}`}`;

  if (account && !account.pk.exists) {
    return (
      <AuthFrame
        footnote="La primera cuenta es la que invita a las demás"
        side={
          <>
            <h2 className="font-display text-[3.5rem] leading-[1.02]">Estrena el servidor.</h2>
            <p className="max-w-[25rem] text-lg leading-relaxed text-zinc-300">
              Aún no hay cuentas. La que crees ahora podrá invitar a otras personas y gestionarlas.
            </p>
          </>
        }
      >
        <Title>Crea la primera cuenta</Title>
        <SignUpForm onDone={() => refreshAccount()} />
        {providers.length > 0 && (
          <>
            <Divider>o créala con tu lista</Divider>
            <ServiceButtons providers={providers} callbackURL={next} errorURL={loginUrl} onError={setServiceError} />
            <ErrorText>{serviceError}</ErrorText>
          </>
        )}
      </AuthFrame>
    );
  }

  return (
    <AuthFrame
      footnote="Servidor privado · las cuentas son por invitación"
      side={
        <>
          <h2 className="font-display text-[3.5rem] leading-[1.02]">
            Sigue donde
            <br />
            lo dejaste.
          </h2>
          <p className="max-w-[25rem] text-lg leading-relaxed text-zinc-300">
            Tu historial, el minuto de cada episodio y Mi lista, iguales en la TV, el ordenador y el móvil.
          </p>
        </>
      }
    >
      <Title>Entrar</Title>
      <form
        className="flex flex-col gap-[1.125rem]"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          const failed = await accountRequest("sign-in", { username, password });
          setBusy(false);
          if (failed) return setError(failed);
          refreshAccount();
        }}
      >
        <Field id="username" label="Usuario">
          <input
            id="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className={INPUT}
          />
        </Field>
        <Field id="password" label="Contraseña">
          <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="current-password" />
        </Field>
        <ErrorText>{error}</ErrorText>
        <button type="submit" disabled={busy || !username.trim() || !password} className={cn(PRIMARY, "mt-1.5")}>
          {busy ? "Entrando…" : "Entrar"}
        </button>
      </form>
      {providers.length > 0 && (
        <>
          <Divider>o con tu lista</Divider>
          <ServiceButtons providers={providers} callbackURL={next} errorURL={loginUrl} onError={setServiceError} />
          <ErrorText>{serviceError}</ErrorText>
        </>
      )}
      <div className="mt-auto flex flex-col gap-2.5 border-t border-line pt-5 text-sm leading-relaxed text-zinc-400 lg:mt-0">
        <p>¿Sin cuenta? Pide un enlace de invitación a quien administra este servidor.</p>
        <Link href="/" className="self-start font-bold text-white hover:text-red-400">
          Seguir sin cuenta →
        </Link>
      </div>
    </AuthFrame>
  );
}

interface InviteDetails {
  valid: boolean;
  inviter?: string;
  expiresAt?: number;
}

const shortDate = (ms: number) => new Date(ms).toLocaleDateString("es", { day: "numeric", month: "short" });

/** /invite/CODE: making an account with an invitation */
export function InviteScreen({ code }: { code: string }) {
  const account = useAccount();
  const router = useRouter();
  const [details, setDetails] = useState<InviteDetails | null>(null);
  const [serviceError, setServiceError] = useSignInError();

  useEffect(() => {
    fetch(`/api/account/invite?code=${encodeURIComponent(code)}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => setDetails({ valid: !!data.valid, inviter: data.inviter, expiresAt: data.expiresAt }))
      .catch(() => setDetails({ valid: false }));
  }, [code]);

  const done = async () => {
    await refreshAccount();
    router.replace("/");
  };
  const inviter = details?.inviter || "Alguien";
  const side = (
    <>
      {details?.valid && (
        <div className="flex items-center gap-3 self-start rounded-full border-[1.5px] border-white bg-black py-2.5 pl-2.5 pr-5 shadow-[6px_6px_0_rgb(var(--c-accent))]">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-amber-400 font-black text-black">
            {inviter.charAt(0).toUpperCase()}
          </span>
          <span className="text-[0.9375rem] leading-snug">
            <strong>{inviter}</strong> te invita
            <br />
            <span className="text-zinc-400">El enlace sirve hasta el {shortDate(details.expiresAt!)}</span>
          </span>
        </div>
      )}
      <h2 className="font-display text-[3.5rem] leading-[1.02]">
        Te han
        <br />
        invitado.
      </h2>
      <ul className="flex flex-col gap-4 text-[1.0625rem] leading-normal text-zinc-300">
        <Bullet>Retoma cada episodio en el minuto en que lo dejaste, en cualquier pantalla.</Bullet>
        <Bullet>Tu Mi lista, tu historial y tus perfiles, solo tuyos.</Bullet>
        <Bullet>Si usas MyAnimeList o AniList, lo que ves se marca allí también.</Bullet>
      </ul>
    </>
  );

  return (
    <AuthFrame side={side} footnote="Cada invitación crea una sola cuenta">
      {details === null || account === null ? (
        <p className="text-zinc-400">Cargando…</p>
      ) : account.pk.signedIn ? (
        <>
          <Title>Ya tienes sesión</Title>
          <p className="leading-relaxed text-zinc-300">
            Estás dentro como <strong>{account.pk.user?.name}</strong>. Para crear otra cuenta con esta invitación, cierra
            antes la sesión.
          </p>
          <Link href="/" className={cn(PRIMARY, "flex items-center justify-center")}>
            Ir al inicio
          </Link>
        </>
      ) : !details.valid ? (
        <>
          <Title>Invitación no válida</Title>
          <p className="leading-relaxed text-zinc-300">
            Este enlace ya se usó, se anuló o ha caducado. Pide otro a quien te lo mandó.
          </p>
          <Link href="/login" className={cn(SECONDARY, "flex items-center justify-center")}>
            Entrar con mi cuenta
          </Link>
        </>
      ) : (
        <>
          <div className="flex flex-col gap-3 lg:hidden">
            <span className="self-start rounded-full border-[1.5px] border-white bg-ink-2 px-3.5 py-1.5 text-[0.8125rem] shadow-[4px_4px_0_rgb(var(--c-accent))]">
              <strong>{inviter}</strong> te invita · hasta el {shortDate(details.expiresAt!)}
            </span>
          </div>
          <Title>Crea tu cuenta</Title>
          <SignUpForm invite={code} onDone={done} />
          {account.providers.length > 0 && (
            <>
              <Divider>o créala con tu lista</Divider>
              <ServiceButtons
                providers={account.providers}
                callbackURL="/"
                errorURL={`/invite/${encodeURIComponent(code)}`}
                // The invitation goes along in a cookie, since the service's sign-in leaves the site
                before={() => accountRequest("invite", { code })}
                onError={setServiceError}
              />
              <ErrorText>{serviceError}</ErrorText>
            </>
          )}
          <p className="mt-auto border-t border-line pt-5 text-sm text-zinc-400 lg:mt-0">
            ¿Ya tienes cuenta?{" "}
            <Link href="/login" className="font-bold text-white hover:text-red-400">
              Entra con ella
            </Link>
          </p>
        </>
      )}
    </AuthFrame>
  );
}
