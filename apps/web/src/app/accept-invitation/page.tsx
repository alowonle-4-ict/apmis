import { AcceptInvitation } from "@/components/accept-invitation";

export default async function AcceptInvitationPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  return <AcceptInvitation initialToken={token} />;
}
