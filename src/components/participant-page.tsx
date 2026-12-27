import type { ReactNode } from "react";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import type { AuthenticatedContext } from "@/lib/auth/session";
import { APPROVED_EVENT_DEFAULTS } from "@/lib/config/event-defaults";
import { getFeatureFlags } from "@/lib/config/feature-flags";
import type { CompetitionEvent } from "@/lib/domain/types";

export function ParticipantPage({ user, event = APPROVED_EVENT_DEFAULTS, eyebrow, title, description, children }: {
  user: AuthenticatedContext | null;
  event?: Pick<CompetitionEvent, "contactEmails" | "maizepagesUrl"> | null;
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-surface-muted">
      <SiteHeader features={getFeatureFlags()} signedIn={Boolean(user)}
        canEditContent={user?.mfaLevel === "aal2" && user.roles.includes("organizer")} />
      <main id="main-content" className="mx-auto w-full max-w-5xl flex-1 px-4 pb-14 pt-9 sm:px-6 sm:pt-12">
        <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-ross-navy">{eyebrow}</p>
        <h1 className="text-3xl font-extrabold tracking-tight text-ross-navy sm:text-4xl">{title}</h1>
        <p className="mb-7 mt-3 max-w-2xl text-sm leading-relaxed text-ink-muted sm:text-base">{description}</p>
        {children}
      </main>
      {event && <SiteFooter contactEmails={event.contactEmails} maizepagesUrl={event.maizepagesUrl} />}
    </div>
  );
}
