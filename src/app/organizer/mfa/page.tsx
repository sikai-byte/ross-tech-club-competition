import { redirect } from "next/navigation";
import { MfaForm } from "@/components/organizer/mfa-form";
import { getAuthenticatedContext } from "@/lib/auth/session";

// Per-user and authorization-gated: never prerender, even when built without Supabase env vars.
export const dynamic = "force-dynamic";

export default async function OrganizerMfaPage() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) redirect("/auth/sign-in");
  if (!ctx.roles.includes("organizer")) redirect("/dashboard");
  if (ctx.mfaLevel === "aal2") redirect("/organizer");

  return (
    <main id="main-content" className="min-h-screen bg-surface-muted px-4 py-12">
      <MfaForm />
    </main>
  );
}
