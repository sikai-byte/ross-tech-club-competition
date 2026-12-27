// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { emptyPublicCloseout, type CloseoutState } from "@/lib/closeout/model";
import { getFeatureFlags } from "@/lib/config/feature-flags";

const mocks = vi.hoisted(() => ({
  enabled: vi.fn(), loadPublic: vi.fn(), rpc: vi.fn(), refresh: vi.fn(),
}));
vi.mock("@/lib/closeout/server", () => ({
  closeoutEnabled: mocks.enabled,
  closeoutPage: async () => ({ db: { rpc: mocks.rpc }, scope: {} }),
  loadPublicCloseout: mocks.loadPublic,
}));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("404"); },
  usePathname: () => "/organizer/closeout",
  useRouter: () => ({ refresh: mocks.refresh }),
}));

import OrganizerCloseoutPage from "@/app/organizer/(dashboard)/closeout/page";
import ShowcasePage from "@/app/showcase/page";
import { OrganizerNav } from "@/components/organizer/nav";
import { SiteHeader } from "@/components/site-header";

const state: CloseoutState = {
  settings: null, teams: [{ id: "one", team_number: 14, team_name: "Loop Studio", showcase_eligible: true }],
  handoff_items: [], showcase_entries: [], rollover_events: [], audit_summary: [],
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.enabled.mockReturnValue(true);
  mocks.rpc.mockResolvedValue({ data: state, error: null });
});
afterEach(() => vi.restoreAllMocks());

it("gates both navigation links", () => {
  const flags = getFeatureFlags({});
  const view = render(<><SiteHeader features={flags} /><OrganizerNav /></>);
  expect(screen.queryByRole("link", { name: "Showcase" })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Closeout" })).not.toBeInTheDocument();
  view.rerender(<><SiteHeader features={{ ...flags, closeoutWorkflowEnabled: true }} /><OrganizerNav closeout /></>);
  expect(screen.getByRole("link", { name: "Showcase" })).toHaveAttribute("href", "/showcase");
  expect(screen.getByRole("link", { name: "Closeout" })).toHaveAttribute("href", "/organizer/closeout");
});

it("renders the organizer controls and shows success and errors from a checklist save", async () => {
  const fetch = vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ error: "Verify the agreement first." }), { status: 400 }));
  const { container } = render(await OrganizerCloseoutPage());
  expect(screen.getByRole("heading", { name: "Closeout & sponsor handoff" })).toBeVisible();
  expect(screen.getByRole("heading", { name: "Publication & survey settings" })).toBeVisible();
  expect(screen.getByRole("heading", { name: "Consented showcase manager" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Download handoff CSV" })).toHaveAttribute("href", expect.stringContaining("handoff_csv"));
  expect(container.textContent?.toLowerCase()).not.toContain("captain");
  fireEvent.click(screen.getAllByText(/Loop Studio/)[0]!);
  fireEvent.click(screen.getByLabelText("Approve sponsor repo access"));
  expect(screen.getByLabelText("Approve public repo visibility")).not.toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: "Save handoff checklist" }));
  await waitFor(() => expect(screen.getByText("Saved.")).toBeVisible());
  const body = fetch.mock.calls[0]![1]!.body as FormData;
  expect(fetch.mock.calls[0]![0]).toBe("/api/closeout/organizer");
  expect(body.get("action")).toBe("upsert_handoff");
  expect(body.get("sponsor_repo_access_approved")).toBe("on");
  expect(body.has("public_repo_visibility_approved")).toBe(false);
  expect(mocks.refresh).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "Save handoff checklist" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Verify the agreement first.");
});

it("clears the grant checkbox when refreshed state shows that the scope changed", async () => {
  const item = {
    team_id: "one", sponsor_repo_access_scope: "sponsor_read_only", sponsor_access_granted_at: "2027-02-26T12:00:00Z",
  };
  mocks.rpc.mockResolvedValueOnce({ data: { ...state, handoff_items: [item] }, error: null });
  const view = render(await OrganizerCloseoutPage());
  fireEvent.click(screen.getAllByText(/Loop Studio/)[0]!);
  const grant = () => screen.getByLabelText("Record access already granted outside the platform");
  expect(grant()).toBeChecked();
  fireEvent.click(grant());
  fireEvent.click(grant());

  mocks.rpc.mockResolvedValueOnce({ error: null, data: { ...state, handoff_items: [{
    ...item, sponsor_repo_access_scope: "club_mediated_handoff", sponsor_access_granted_at: null,
  }] } });
  view.rerender(await OrganizerCloseoutPage());
  expect(grant()).not.toBeChecked();
});

it("renders informative empty and load-error organizer states", async () => {
  mocks.rpc.mockResolvedValueOnce({ data: { ...state, teams: [] }, error: null });
  const view = render(await OrganizerCloseoutPage());
  expect(screen.getByText("No eligible finalist or award-winning teams yet.")).toBeVisible();
  mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "private details" } });
  view.rerender(await OrganizerCloseoutPage());
  expect(screen.getByRole("alert")).toHaveTextContent("Could not load closeout records.");
  expect(screen.queryByText("private details")).not.toBeInTheDocument();
});

it("404s when disabled, shows an unpublished state, and displays approved public content", async () => {
  mocks.enabled.mockReturnValueOnce(false);
  await expect(ShowcasePage()).rejects.toThrow("404");
  expect(mocks.loadPublic).not.toHaveBeenCalled();
  mocks.loadPublic.mockResolvedValueOnce(null);
  const view = render(await ShowcasePage());
  expect(screen.getByRole("heading", { name: "Showcase not yet published" })).toBeVisible();
  expect(screen.queryByRole("link", { name: "Take the participant survey" })).not.toBeInTheDocument();
  mocks.loadPublic.mockResolvedValueOnce({
    ...emptyPublicCloseout, showcase_published: true, recap_summary: "Two rounds and a live demo day.",
    survey_url: "https://example.com/survey",
    entries: [{
      team_number: 14, team_name: "Loop Studio", product_title: "Loop", award_label: "Audience award",
      approved_summary: "A guided transit planner.", walkthrough_url: "https://example.com/video",
      demo_url: null, public_repo_url: null,
    }],
  });
  view.rerender(await ShowcasePage());
  expect(screen.getByRole("heading", { name: "Event recap" })).toBeVisible();
  expect(screen.getByRole("heading", { name: "Loop" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Watch walkthrough" })).toHaveAttribute("rel", "noopener noreferrer");
  expect(screen.getByRole("link", { name: "Take the participant survey" })).toHaveAttribute("href", "https://example.com/survey");
  expect(screen.queryByRole("link", { name: "View public repository" })).not.toBeInTheDocument();
});
