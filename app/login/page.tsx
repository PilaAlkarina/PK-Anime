import type { Metadata } from "next";
import { LoginScreen } from "@/components/account/auth-screens";

export const metadata: Metadata = {
  title: "Entrar · PK Anime",
  robots: { index: false, follow: false },
};

/** Only a path on this site, so ?next= can't send anyone elsewhere */
function safeNext(next: string | undefined) {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}

/** Signing in to an account; ?next= is where to go afterwards */
export default function LoginPage({ searchParams }: { searchParams: { next?: string } }) {
  return <LoginScreen next={safeNext(searchParams.next)} />;
}
