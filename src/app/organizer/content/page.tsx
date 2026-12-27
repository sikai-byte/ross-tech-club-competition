import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { OrganizerContentEditor } from "@/components/organizer-content-editor";
import { requireEventRole } from "@/lib/auth/session";
import { getOrganizerEventContent } from "@/lib/content/public-content";
import { getPreviewContent } from "@/lib/dev/content-preview";

export const dynamic = "force-dynamic";

export default async function OrganizerContentPage() {
  const { decision } = await requireEventRole("organizer");
  const preview = process.env.NODE_ENV !== "production" && process.env.DEV_PREVIEW_ORGANIZER === "true";
  if (!preview && !decision.allowed) {
    if (decision.code === "unauthenticated") redirect("/auth/sign-in");
    return (
      <main id="main-content" className="mx-auto max-w-3xl px-4 py-16">
        <p className="text-sm font-semibold text-ink-muted">403 · Organizer access</p>
        <h1 className="mt-2 text-3xl font-bold text-ross-navy">
          {decision.code === "mfa_required" ? "Multi-factor authentication required" : "Access denied"}
        </h1>
        <p className="mt-3 text-ink-muted">{decision.message}</p>
        {decision.code === "mfa_required" && (
          <Link href="/organizer/mfa" className="mt-6 block font-semibold text-ross-navy underline">Verify your authenticator code</Link>
        )}
        <Link href="/dashboard" className="mt-6 inline-block font-semibold text-ross-navy underline">Back to dashboard</Link>
      </main>
    );
  }

  const content = preview ? getPreviewContent() : await getOrganizerEventContent();
  if (!content) notFound();
  return <OrganizerContentEditor initialContent={content} preview={preview} />;
}
