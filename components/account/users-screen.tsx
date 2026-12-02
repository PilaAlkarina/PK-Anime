"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { UserPlus } from "lucide-react";
import { useIsTv } from "@/components/ui-mode";
import { PageFrame, useMounted } from "@/components/tv/page-frame";
import { useAccount } from "@/lib/library/account";
import { cn } from "@/lib/utils";

/**
 * Usuarios (/users), for the server's first account: invitations (make one, share its link or
 * QR, withdraw it, see who used each) and every account, with its devices and last use, to sign
 * it out everywhere or delete it.
 */

interface InviteRecord {
  code: string;
  createdAt: number;
  expiresAt: number;
  status: "pending" | "used" | "expired";
  usedAt: number | null;
  usedBy: { name: string; username: string | null } | null;
  /** Pending ones only */
  url?: string;
  qr?: string;
}

interface UserSummary {
  id: string;
  name: string;
  username: string | null;
  image: string | null;
  createdAt: string;
  services: ("myanimelist" | "anilist")[];
  devices: number;
  lastSeen: string | null;
  invitedBy: string | null;
}

const SERVICE_NAMES = { myanimelist: "MyAnimeList", anilist: "AniList" } as const;
const AVATAR_COLORS = ["#FFD23F", "#2EE6FF", "#A6E35A", "#FF5C9A", "#8B7CFF", "#FF8A1F"];

const shortDate = (date: string | number) => new Date(date).toLocaleDateString("es", { day: "numeric", month: "short" });
/** "G9CY JN9N MW": easier to read out or type */
const spaced = (code: string) => code.replace(/(.{4})(?=.)/g, "$1 ");

/** Sessions move forward once a day, so this only goes down to days; none signed in: unknown */
function lastSeenLabel(iso: string | null, devices: number) {
  if (!iso || devices === 0) return "—";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return days <= 0 ? "hoy" : days === 1 ? "ayer" : `hace ${days} días`;
}

async function send(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => null);
  return res?.ok ?? false;
}

const CHIP = "rounded-full px-2.5 py-0.5 text-xs font-bold";
const SMALL_BUTTON = "h-9 rounded-full px-3.5 text-[0.8125rem] font-bold transition-colors";

function Avatar({ user, index }: { user: UserSummary; index: number }) {
  if (user.image) return <img src={user.image} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />;
  return (
    <span
      aria-hidden
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-black text-black"
      style={{ backgroundColor: AVATAR_COLORS[index % AVATAR_COLORS.length] }}
    >
      {user.name.charAt(0).toUpperCase()}
    </span>
  );
}

function NewInvite({ invite, copied, onCopy }: { invite: InviteRecord; copied: boolean; onCopy: () => void }) {
  return (
    <div className="flex gap-5 rounded-[1.25rem] border-[1.5px] border-white bg-ink-2 p-6 shadow-[8px_8px_0_rgb(var(--c-accent))] md:w-[26rem] md:shrink-0">
      {invite.qr && (
        <div
          role="img"
          aria-label="Código QR del enlace de invitación"
          className="h-[8.25rem] w-[8.25rem] shrink-0 rounded-xl bg-white p-2 [&>svg]:h-full [&>svg]:w-full"
          dangerouslySetInnerHTML={{ __html: invite.qr }}
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <p className="text-[0.8125rem] font-bold tracking-[0.08em] text-amber-400">INVITACIÓN NUEVA</p>
        <p className="whitespace-nowrap font-display text-xl tracking-[0.04em]">{spaced(invite.code)}</p>
        <p className="text-[0.8125rem] leading-normal text-zinc-400">
          Sirve una vez, hasta el {shortDate(invite.expiresAt)}. Escanéalo con el móvil o manda el enlace.
        </p>
        <button type="button" onClick={onCopy} className="h-10 self-start rounded-full bg-white px-[1.125rem] text-sm font-black text-black">
          {copied ? "Enlace copiado" : "Copiar enlace"}
        </button>
      </div>
    </div>
  );
}

function InviteRow({
  invite,
  copied,
  onCopy,
  onRevoke,
}: {
  invite: InviteRecord;
  copied: boolean;
  onCopy: () => void;
  onRevoke: () => void;
}) {
  const status = {
    pending: <span className={cn(CHIP, "bg-ink-3 text-amber-400")}>Pendiente</span>,
    used: <span className={cn(CHIP, "bg-ink-3 text-zinc-300")}>Usada</span>,
    expired: <span className={cn(CHIP, "bg-ink-3 text-zinc-400")}>Caducada</span>,
  }[invite.status];
  const detail =
    invite.status === "pending" ? (
      `hasta el ${shortDate(invite.expiresAt)}`
    ) : invite.status === "used" ? (
      <>
        por <strong className="text-white">{invite.usedBy ? invite.usedBy.username ?? invite.usedBy.name : "una cuenta eliminada"}</strong>
        {invite.usedAt ? ` el ${shortDate(invite.usedAt)}` : ""}
      </>
    ) : (
      `el ${shortDate(invite.expiresAt)}, sin usar`
    );
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-3 text-sm">
      <span className={cn("font-mono", invite.status === "pending" ? "text-white" : "text-zinc-400")}>{spaced(invite.code)}</span>
      {status}
      <span className="flex-1 text-zinc-400">{detail}</span>
      {invite.status === "pending" && (
        <span className="flex gap-2">
          <button type="button" onClick={onCopy} className={cn(SMALL_BUTTON, "border-[1.5px] border-line hover:border-white")}>
            {copied ? "Copiado" : "Copiar"}
          </button>
          <button type="button" onClick={onRevoke} className={cn(SMALL_BUTTON, "text-zinc-400 hover:text-white")}>
            Anular
          </button>
        </span>
      )}
    </li>
  );
}

export function UsersScreen() {
  const mounted = useMounted();
  const isTv = useIsTv();
  const account = useAccount();
  const [users, setUsers] = useState<UserSummary[] | null>(null);
  const [invites, setInvites] = useState<InviteRecord[] | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isOwner = !!account?.pk.isOwner;

  const load = () => {
    fetch("/api/account/users", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => setUsers(data.success ? data.users : []))
      .catch(() => setUsers([]));
    fetch("/api/account/invites", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => setInvites(data.success ? data.invites : []))
      .catch(() => setInvites([]));
  };
  useEffect(() => {
    if (isOwner) load();
  }, [isOwner]);

  const invite = async () => {
    setError(null);
    const res = await fetch("/api/account/invites", { method: "POST" }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!data?.success) return setError("No se pudo crear la invitación. Vuelve a intentarlo.");
    setFresh(data.invite.code);
    load();
  };
  const copy = async (record: InviteRecord) => {
    try {
      await navigator.clipboard.writeText(record.url ?? `${window.location.origin}/invite/${record.code}`);
      setCopied(record.code);
    } catch {
      setError("No se pudo copiar. Abre el enlace del QR o cópialo a mano.");
    }
  };
  const act = async (ok: Promise<boolean>, failure: string) => {
    setError(null);
    if (!(await ok)) setError(failure);
    load();
  };

  const featured = invites?.find((i) => i.status === "pending" && (fresh ? i.code === fresh : true)) ?? null;

  if (!account) return <PageFrame title="Usuarios" ready={false}>{null}</PageFrame>;

  if (!isOwner || isTv) {
    return (
      <PageFrame title="Usuarios" ready={mounted}>
        <p className="max-w-[60rem] text-base text-zinc-400 tv:text-2xl">
          {isTv
            ? "Los usuarios se gestionan desde el ordenador o el móvil, en Cuenta → Usuarios."
            : "Solo la primera cuenta del servidor gestiona los usuarios y las invitaciones."}
        </p>
        {!isTv && (
          <Link href="/account" className="mt-6 inline-block font-bold text-white hover:text-red-400">
            ← Volver a Cuenta
          </Link>
        )}
      </PageFrame>
    );
  }

  return (
    <PageFrame title="Usuarios" subtitle="Solo tú ves esta página: eres la primera cuenta del servidor." ready={mounted}>
      <div className="flex flex-col gap-10">
        <div className="flex flex-col gap-5 md:flex-row">
          {featured ? (
            <NewInvite invite={featured} copied={copied === featured.code} onCopy={() => copy(featured)} />
          ) : (
            <div className="flex flex-col items-start justify-center gap-4 rounded-[1.25rem] border border-line bg-ink-2 p-6 md:w-[26rem] md:shrink-0">
              <p className="text-[0.9375rem] leading-relaxed text-zinc-300">
                Para que alguien tenga cuenta, mándale un enlace de invitación. Cada uno crea una sola cuenta y caduca a
                los 7 días.
              </p>
            </div>
          )}
          <section aria-labelledby="invites-title" className="flex flex-1 flex-col rounded-[1.25rem] border border-line bg-ink-2 px-6 py-5">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <h2 id="invites-title" className="flex-1 text-base font-black">
                Invitaciones
              </h2>
              <button
                type="button"
                onClick={invite}
                className="flex h-11 items-center gap-2 rounded-full bg-brand px-5 text-[0.9375rem] font-black text-black shadow-hard active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
              >
                <UserPlus className="h-5 w-5" aria-hidden /> Invitar a alguien
              </button>
            </div>
            {invites === null ? (
              <p className="text-sm text-zinc-400">Cargando…</p>
            ) : invites.length === 0 ? (
              <p className="border-t border-line pt-3 text-sm text-zinc-400">Aún no has invitado a nadie.</p>
            ) : (
              <ul>
                {invites.map((record) => (
                  <InviteRow
                    key={record.code}
                    invite={record}
                    copied={copied === record.code}
                    onCopy={() => copy(record)}
                    onRevoke={() => act(send("/api/account/invites", "DELETE", { code: record.code }), "No se pudo anular.")}
                  />
                ))}
              </ul>
            )}
          </section>
        </div>

        {error && (
          <p role="alert" className="text-red-400">
            {error}
          </p>
        )}

        <section aria-labelledby="accounts-title" className="flex flex-col gap-4">
          <h2 id="accounts-title" className="text-[1.375rem] font-black">
            Cuentas {users && <span className="ml-2 text-[0.9375rem] font-normal text-zinc-400">{users.length}</span>}
          </h2>
          {users === null ? (
            <p className="text-sm text-zinc-400">Cargando…</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[46rem] border-collapse text-[0.9375rem]">
                <thead>
                  <tr className="text-left text-[0.8125rem] text-zinc-400">
                    <th scope="col" className="pb-3 pr-4 font-bold">Usuario</th>
                    <th scope="col" className="px-4 pb-3 font-bold">Listas vinculadas</th>
                    <th scope="col" className="px-4 pb-3 font-bold">Dispositivos</th>
                    <th scope="col" className="px-4 pb-3 font-bold">Última vez</th>
                    <th scope="col" className="pb-3 pl-4 text-right font-bold">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((user, index) => {
                    const me = user.id === account.pk.userId;
                    const label = user.username ?? user.name;
                    return (
                      <tr key={user.id} className="border-y border-line">
                        <td className="py-4 pr-4">
                          <div className="flex items-center gap-3.5">
                            <Avatar user={user} index={index} />
                            <div className="flex flex-col">
                              <span className="font-bold">
                                {user.name}
                                {user.username && user.username.toLowerCase() !== user.name.toLowerCase() && (
                                  <span className="ml-1.5 font-normal text-zinc-400">@{user.username}</span>
                                )}
                                {me && <span className={cn(CHIP, "ml-2 bg-brand text-[0.6875rem] font-black text-black")}>TÚ · ADMIN</span>}
                              </span>
                              <span className="text-[0.8125rem] text-zinc-400">
                                desde el {shortDate(user.createdAt)}
                                {user.invitedBy && ` · invitación de ${user.invitedBy}`}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          {user.services.length === 0 ? (
                            <span className="text-zinc-500">Ninguna</span>
                          ) : (
                            <span className="flex flex-wrap gap-1.5">
                              {user.services.map((service) => (
                                <span key={service} className="rounded-full border-[1.5px] border-line px-3 py-1 text-[0.8125rem] font-bold">
                                  {SERVICE_NAMES[service]}
                                </span>
                              ))}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-4 text-zinc-300">{user.devices}</td>
                        <td className="px-4 py-4 text-zinc-300">{lastSeenLabel(user.lastSeen, user.devices)}</td>
                        <td className="py-4 pl-4">
                          {me ? (
                            <span className="block text-right text-[0.8125rem] text-zinc-500">—</span>
                          ) : (
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                disabled={user.devices === 0}
                                onClick={() => {
                                  if (!window.confirm(`¿Cerrar la sesión de ${label} en todos sus dispositivos?`)) return;
                                  act(send("/api/account/users", "POST", { userId: user.id }), "No se pudieron cerrar sus sesiones.");
                                }}
                                className={cn(SMALL_BUTTON, "border-[1.5px] border-line hover:border-white disabled:opacity-40")}
                              >
                                Cerrar sus sesiones
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const sure = window.confirm(
                                    `¿Eliminar la cuenta de ${label}? Se borra su biblioteca del servidor y no se puede deshacer. Sus listas de MyAnimeList o AniList no se tocan.`
                                  );
                                  if (sure) act(send("/api/account/users", "DELETE", { userId: user.id }), "No se pudo eliminar la cuenta.");
                                }}
                                className={cn(SMALL_BUTTON, "border-[1.5px] border-red-500 text-red-400 hover:bg-red-500 hover:text-black")}
                              >
                                Eliminar
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-[0.8125rem] leading-relaxed text-zinc-500">
            Eliminar una cuenta borra su biblioteca del servidor y desvincula sus listas. Lo que esté en MyAnimeList o AniList
            no se toca.
          </p>
        </section>
      </div>
    </PageFrame>
  );
}
