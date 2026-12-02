import type { Metadata } from "next";
import { InviteScreen } from "@/components/account/auth-screens";

export const metadata: Metadata = {
  title: "Invitación · PK Anime",
  robots: { index: false, follow: false },
};

/** The link an invitation gives: makes an account with it */
export default function InvitePage({ params }: { params: { code: string } }) {
  return <InviteScreen code={params.code} />;
}
