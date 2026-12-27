// @vitest-environment node
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SignInPage from "@/app/auth/sign-in/page";
import DashboardPage from "@/app/dashboard/page";
import { APPROVED_EVENT_DEFAULTS } from "@/lib/config/event-defaults";

const { auth, publicContent } = vi.hoisted(() => ({ auth: vi.fn(), publicContent: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getAuthenticatedContext: auth }));
vi.mock("@/lib/content/public-content", () => ({ getPublicEventContent: publicContent }));
vi.mock("@/components/site-header", () => ({ SiteHeader: () => null }));
vi.mock("@/components/sign-in-form", () => ({ SignInForm: () => null }));
vi.mock("@/lib/data/profile", () => ({ loadOwnProfile: async () => null }));
vi.mock("@/lib/data/dashboard", () => ({
  loadDashboardData: async () => ({ team: null, registrationOpen: false, milestones: [], announcements: [] }),
}));
vi.mock("@/lib/data/agreements", () => ({
  loadAgreements: async () => ({ agreements: [], acceptances: [] }),
  getBindingAgreementStatus: () => ({ label: "Binding terms not yet approved" }),
}));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("React", React);
});

afterEach(() => vi.unstubAllGlobals());

describe.each([
  { name: "sign-in", Page: SignInPage },
  { name: "dashboard", Page: DashboardPage },
])("$name footer", ({ Page }) => {
  beforeEach(() => {
    auth.mockResolvedValue(Page === DashboardPage
      ? { email: "participant@example.com", roles: ["participant"], mfaLevel: "aal1" }
      : null);
  });

  it("renders published contact details and MaizePages link instead of static copy", async () => {
    publicContent.mockResolvedValue({
      event: {
        ...APPROVED_EVENT_DEFAULTS,
        contactEmails: ["organizer@example.com"],
        maizepagesUrl: "https://maizepages.umich.edu/event/123",
      },
    });

    const markup = renderToStaticMarkup(await Page());
    expect(markup).toContain('href="mailto:organizer@example.com"');
    expect(markup).toContain('href="https://maizepages.umich.edu/event/123"');
    expect(markup).not.toContain(`mailto:${APPROVED_EVENT_DEFAULTS.contactEmails[0]}`);
    expect(markup).not.toContain('href="/organizer"');
  });

  it("leaves the page available without displaying unpublished event details", async () => {
    publicContent.mockResolvedValue(null);
    const markup = renderToStaticMarkup(await Page());
    expect(markup).toContain('id="main-content"');
    expect(markup).not.toContain("<footer");
  });

  it("leaves the page available with safe contact details if content loading fails", async () => {
    publicContent.mockRejectedValue(new Error("Content storage unavailable"));
    const markup = renderToStaticMarkup(await Page());
    expect(markup).toContain('id="main-content"');
    expect(markup).toContain(`href="mailto:${APPROVED_EVENT_DEFAULTS.contactEmails[0]}"`);
    expect(markup).not.toContain("View official listing on MaizePages");
  });
});

it("redirects an unauthenticated dashboard visitor before loading the footer", async () => {
  auth.mockResolvedValue(null);
  await expect(DashboardPage()).rejects.toThrow("NEXT_REDIRECT");
  expect(publicContent).not.toHaveBeenCalled();
});

it("redirects an authenticated sign-in visitor before loading the footer", async () => {
  auth.mockResolvedValue({ email: "participant@example.com" });
  await expect(SignInPage()).rejects.toThrow("NEXT_REDIRECT");
  expect(publicContent).not.toHaveBeenCalled();
});

it("keeps the organizer dashboard link on the individual dashboard", async () => {
  auth.mockResolvedValue({ email: "organizer@example.com", roles: ["organizer"], mfaLevel: "aal1" });
  publicContent.mockResolvedValue(null);
  const markup = renderToStaticMarkup(await DashboardPage());
  expect(markup).toContain('href="/organizer"');
  expect(markup).toContain("Next action");
});
