import { notFound, redirect } from "next/navigation";
import { isInvitation } from "@/lib/saas/forms";

export default async function LegacyProjectInvitation({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isInvitation(token)) notFound();
  redirect(`/join#${token}`);
}
