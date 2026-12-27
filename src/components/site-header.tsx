import Link from "next/link";
import type { FeatureFlags } from "@/lib/config/feature-flags";

interface SiteHeaderProps {
  features: FeatureFlags;
}

export function SiteHeader({ features }: SiteHeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-surface-border/80 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-2.5 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center gap-3 rounded-md pr-2 transition-opacity hover:opacity-90"
        >
          <span
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-ross-navy font-display text-sm font-extrabold tracking-tight text-ross-maize shadow-sm"
          >
            RT
          </span>
          <div className="leading-tight">
            <span className="block font-display text-sm font-bold tracking-tight text-ross-navy">
              Ross Tech Club
            </span>
            <span className="block text-xs font-medium text-ink-muted">
              Product Case Competition · 2027
            </span>
          </div>
        </Link>

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-1 text-sm font-medium text-ink-muted md:flex"
        >
          <Link
            href="/#overview"
            className="inline-flex min-h-[44px] items-center rounded-md px-3.5 transition-colors hover:bg-surface-muted hover:text-ross-navy"
          >
            Overview
          </Link>
          <Link
            href="/#timeline"
            className="inline-flex min-h-[44px] items-center rounded-md px-3.5 transition-colors hover:bg-surface-muted hover:text-ross-navy"
          >
            Timeline
          </Link>
          <Link
            href="/#faq"
            className="inline-flex min-h-[44px] items-center rounded-md px-3.5 transition-colors hover:bg-surface-muted hover:text-ross-navy"
          >
            FAQ
          </Link>
        </nav>

        <div className="flex items-center">
          {features.registrationEnabled ? (
            <Link
              href="/auth/sign-in"
              className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-ross-navy px-4 text-sm font-semibold text-white transition-colors hover:bg-ross-navy-soft"
            >
              Register / Sign in
            </Link>
          ) : (
            <Link
              href="/auth/sign-in"
              className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-surface-border px-4 text-sm font-semibold text-ross-navy transition-colors hover:border-ross-navy hover:bg-surface-muted"
            >
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
