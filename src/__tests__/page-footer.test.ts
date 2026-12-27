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

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("React", React);
  auth.mockResolvedValue({ email: "participant@example.com", roles: ["participant"], mfaLevel: "aal1" });
});

afterEach(() => vi.unstubAllGlobals());

describe.each([
  { name: "sign-in", Page: SignInPage },
  { name: "dashboard", Page: DashboardPage },
])("$name footer", ({ Page }) => {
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
