"use client";

import Link from "next/link";
import { Menu, X } from "lucide-react";
import { useState } from "react";
import { SignOutButton } from "@/components/sign-out-button";
import type { FeatureFlags } from "@/lib/config/feature-flags";

interface SiteHeaderProps {
  features: FeatureFlags;
  signedIn?: boolean;
  canEditContent?: boolean;
  fullBleed?: boolean;
}

export function SiteHeader({ features, signedIn, canEditContent, fullBleed }: SiteHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const primaryAuth = signedIn || features.registrationEnabled;
  const navLink = "inline-flex min-h-[44px] items-center rounded-md px-3.5 transition-colors hover:bg-surface-muted hover:text-ross-navy";
  const authLink = signedIn
    ? { href: "/dashboard", label: "My dashboard" }
    : { href: "/auth/sign-in", label: features.registrationEnabled ? "Register / Sign in" : "Sign in" };

  return (
    <header className="sticky top-0 z-40 border-b border-surface-border/80 bg-white/95 backdrop-blur">
      <div
        className={`flex flex-wrap items-center justify-between gap-x-4 py-2.5 ${
          fullBleed
            ? "w-full px-4 sm:px-6 lg:px-10 xl:px-12"
            : "mx-auto max-w-6xl px-4 sm:px-6 lg:px-8"
        }`}
      >
        <Link href="/" className="inline-flex min-h-[44px] items-center gap-3 rounded-md pr-2 transition-opacity hover:opacity-90">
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

        <button
          type="button"
          aria-label={menuOpen ? "Close main menu" : "Open main menu"}
          aria-expanded={menuOpen}
          aria-controls="site-navigation"
          onClick={() => setMenuOpen(!menuOpen)}
          className="inline-grid min-h-[44px] min-w-[44px] place-items-center rounded-md border border-surface-border text-ross-navy md:hidden"
        >
          {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
        </button>

        <nav
          id="site-navigation"
          aria-label="Primary navigation"
          className={`${menuOpen ? "flex" : "hidden"} mt-3 w-full flex-col gap-1 border-t border-surface-border pt-4 text-sm font-medium text-ink-muted md:mt-0 md:flex md:w-auto md:flex-row md:items-center md:gap-1 md:border-0 md:pt-0 ${signedIn ? "md:flex-wrap" : ""}`}
        >
          <Link href="/#overview" onClick={() => setMenuOpen(false)} className={navLink}>
            Overview
          </Link>
          <Link href="/#timeline" onClick={() => setMenuOpen(false)} className={navLink}>
            Timeline
          </Link>
          <Link href="/#faq" onClick={() => setMenuOpen(false)} className={navLink}>
            FAQ
          </Link>
          <Link href="/intro-to-devin" onClick={() => setMenuOpen(false)} className={navLink}>
            Intro to Devin
          </Link>
          <Link href="/demo" onClick={() => setMenuOpen(false)} className={navLink}>
            Demo
          </Link>
          {features.participantResourcesEnabled && (
            <Link href="/resources" onClick={() => setMenuOpen(false)} className={navLink}>Resources</Link>
          )}
          {features.finalsWorkflowEnabled && (
            <Link href="/finals/gallery" onClick={() => setMenuOpen(false)} className={navLink}>Finals</Link>
          )}
          {features.closeoutWorkflowEnabled && (
            <Link href="/showcase" onClick={() => setMenuOpen(false)} className={navLink}>Showcase</Link>
          )}
          {signedIn && (
            <>
              <Link href="/profile" onClick={() => setMenuOpen(false)} className={navLink}>
                Profile
              </Link>
              <Link href="/agreements" onClick={() => setMenuOpen(false)} className={navLink}>
                Rules &amp; Privacy
              </Link>
            </>
          )}
          {canEditContent && (
            <Link href="/organizer/content" onClick={() => setMenuOpen(false)} className={navLink}>
              Content editor
            </Link>
          )}
          <Link
            href={authLink.href}
            onClick={() => setMenuOpen(false)}
            className={`inline-flex min-h-[44px] items-center justify-center self-start rounded-md px-4 text-sm font-semibold transition-colors ${primaryAuth
              ? "bg-ross-navy text-white hover:bg-ross-navy-soft"
              : "border border-surface-border text-ross-navy hover:border-ross-navy hover:bg-surface-muted"}`}
          >
            {authLink.label}
          </Link>
          {signedIn && <SignOutButton />}
        </nav>
      </div>
    </header>
  );
}
