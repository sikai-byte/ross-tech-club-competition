import Link from "next/link";
import type { FeatureFlags } from "@/lib/config/feature-flags";

interface SiteHeaderProps {
  features: FeatureFlags;
}

export function SiteHeader({ features }: SiteHeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-surface-border bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex h-9 w-9 items-center justify-center rounded-md bg-ross-navy text-sm font-bold tracking-tight text-ross-maize"
          >
            RT
          </span>
          <div className="leading-tight">
            <span className="block text-sm font-bold tracking-tight text-ross-navy">
              Ross Tech Club
            </span>
            <span className="block text-xs text-ink-muted">
              Product Case Competition · 2027
            </span>
          </div>
        </Link>

        <nav aria-label="Primary navigation" className="hidden items-center gap-6 text-sm font-medium text-ink-muted md:flex">
          <Link href="/#overview" className="transition-colors hover:text-ross-navy">
            Overview
          </Link>
          <Link href="/#timeline" className="transition-colors hover:text-ross-navy">
            Timeline
          </Link>
          <Link href="/#faq" className="transition-colors hover:text-ross-navy">
            FAQ
          </Link>
        </nav>

        <div className="flex items-center gap-3">
          {features.registrationEnabled ? (
            <Link
              href="/auth/sign-in"
              className="rounded-md bg-ross-navy px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-ross-navy-soft"
            >
              Register / Sign in
            </Link>
          ) : (
            <Link
              href="/auth/sign-in"
              className="rounded-md border border-ross-navy px-3.5 py-2 text-sm font-semibold text-ross-navy transition-colors hover:bg-surface-muted"
            >
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
