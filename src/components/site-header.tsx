"use client";

import Link from "next/link";
import { Menu, X } from "lucide-react";
import { useState } from "react";
import type { FeatureFlags } from "@/lib/config/feature-flags";

interface SiteHeaderProps {
  features: FeatureFlags;
  signedIn?: boolean;
  canEditContent?: boolean;
}

export function SiteHeader({ features, signedIn, canEditContent }: SiteHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const authLink = signedIn
    ? { href: "/dashboard", label: "My dashboard" }
    : { href: "/auth/sign-in", label: features.registrationEnabled ? "Register / Sign in" : "Sign in" };

  return (
    <header className="sticky top-0 z-40 border-b border-surface-border bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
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

        <button
          type="button"
          aria-label={menuOpen ? "Close main menu" : "Open main menu"}
          aria-expanded={menuOpen}
          aria-controls="site-navigation"
          onClick={() => setMenuOpen(!menuOpen)}
          className="rounded-md border border-surface-border p-2 text-ross-navy md:hidden"
        >
          {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
        </button>

        <nav
          id="site-navigation"
          aria-label="Primary navigation"
          className={`${menuOpen ? "flex" : "hidden"} mt-3 w-full flex-col gap-4 border-t border-surface-border pt-4 text-sm font-medium text-ink-muted md:mt-0 md:flex md:w-auto md:flex-row md:items-center md:gap-6 md:border-0 md:pt-0`}
        >
          <Link href="/#overview" onClick={() => setMenuOpen(false)} className="hover:text-ross-navy">
            Overview
          </Link>
          <Link href="/#timeline" onClick={() => setMenuOpen(false)} className="hover:text-ross-navy">
            Timeline
          </Link>
          <Link href="/#faq" onClick={() => setMenuOpen(false)} className="hover:text-ross-navy">
            FAQ
          </Link>
          {canEditContent && (
            <Link href="/organizer/content" onClick={() => setMenuOpen(false)} className="hover:text-ross-navy">
              Content editor
            </Link>
          )}
          <Link
            href={authLink.href}
            onClick={() => setMenuOpen(false)}
            className="self-start rounded-md bg-ross-navy px-4 py-2 font-semibold text-white hover:bg-ross-navy-soft"
          >
            {authLink.label}
          </Link>
        </nav>
      </div>
    </header>
  );
}
