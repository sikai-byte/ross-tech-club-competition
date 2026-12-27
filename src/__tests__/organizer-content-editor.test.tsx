import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OrganizerContentEditor } from "@/components/organizer-content-editor";
import { getPreviewContent } from "@/lib/dev/content-preview";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("shows the locked registration window from live settings and leaves it out of published copy", async () => {
  const preview = getPreviewContent();
  const kickoffLockedAt = "2027-01-20T17:00:00.527631Z";
  const content = {
    ...preview,
    kickoffLockedAt,
    event: { ...preview.event, registrationEnabled: false, registrationCloseAt: kickoffLockedAt },
    eventDraft: { ...preview.eventDraft!, registrationEnabled: true, registrationCloseAt: "2027-01-25T17:00:00Z" },
  };
  const fetch = vi.fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(Response.json({ saved: true }))
    .mockResolvedValueOnce(Response.json({ ...content, eventDraft: null }));
  vi.stubGlobal("fetch", fetch);
  render(<OrganizerContentEditor initialContent={content} preview={false} />);

  expect(screen.getByText(/^Locked at kickoff/)).toBeTruthy();
  const enabled = screen.getByRole<HTMLInputElement>("checkbox", { name: "Enable registration" });
  const opens = screen.getByRole<HTMLInputElement>("textbox", { name: "Registration opens (ET)" });
  const cutoff = screen.getByRole<HTMLInputElement>("textbox", { name: "Registration cutoff (ET)" });
  expect([enabled.disabled, opens.disabled, cutoff.disabled]).toEqual([true, true, true]);
  expect(enabled.checked).toBe(false);
  expect(cutoff.value).toBe("2027-01-20T12:00:00-05:00");

  fireEvent.change(screen.getByRole("textbox", { name: "Headline" }), { target: { value: "New headline" } });
  fireEvent.click(screen.getByRole("button", { name: "Publish" }));
  expect(await screen.findByText("Event settings published.")).toBeTruthy();
  expect(fetch.mock.calls[0]?.[0]).toBe("/api/organizer/content/event");
  const body = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body));
  expect(body).toMatchObject({ action: "publish", copy: { tagline: "New headline" } });
  expect(body.copy).not.toHaveProperty("registrationEnabled");
  expect(body.copy).not.toHaveProperty("registrationOpenAt");
  expect(body.copy).not.toHaveProperty("registrationCloseAt");
});
