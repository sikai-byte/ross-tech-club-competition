import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProfileForm } from "@/components/profile-form";
import { SYNTHETIC_PROFILES } from "@/lib/dev/synthetic-fixtures";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const profile = SYNTHETIC_PROFILES[0];
if (!profile) throw new Error("Missing synthetic profile fixture");

beforeEach(() => vi.stubGlobal("React", React));
afterEach(() => vi.unstubAllGlobals());

describe("degree program selection", () => {
  it("lists all four Ross master's programs and all three MBA options", () => {
    render(<ProfileForm profile={profile} onboarding synthetic />);
    for (const name of [
      "MBA",
      "Remote MBA",
      "Weekend MBA",
      "Master of Management (MM)",
      "Master of Accounting (MAcc)",
      "Master of Supply Chain Management (MSCM)",
      "Master of Business Analytics (MBAn)",
    ]) {
      expect(screen.getByRole("option", { name })).toBeDefined();
    }
    expect(screen.queryByRole("option", { name: "One-year master's (not listed)" })).toBeNull();
    expect(screen.queryByRole("option", { name: "Other / needs review" })).toBeNull();
    expect((screen.getByLabelText("Degree program") as HTMLSelectElement).value).toBe("");
  });

  it("saves a named program as a one-year master's and shows a save error when rejected", async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: false, json: async () => ({ message: "Try again." }) });
    vi.stubGlobal("fetch", fetch);
    render(<ProfileForm profile={profile} />);
    fireEvent.change(screen.getByLabelText("Degree program"), { target: { value: "Master of Accounting (MAcc)" } });
    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Try again."));
    expect(fetch).toHaveBeenCalledWith("/api/profile", expect.objectContaining({
      body: expect.any(String),
    }));
    const body = fetch.mock.calls[0]?.[1].body;
    expect(JSON.parse(body)).toMatchObject({
      programCategory: "one_year_masters",
      programDetail: "Master of Accounting (MAcc)",
    });
  });

  it("selects the named option for an existing profile with its full program name", () => {
    render(<ProfileForm profile={{ ...profile, programCategory: "one_year_masters", programDetail: "Master of Management" }} />);
    expect((screen.getByLabelText("Degree program") as HTMLSelectElement).value).toBe("Master of Management (MM)");
  });

  it.each([
    ["Master of Management (MM)", "mba"],
    ["Master of Management", "weekend_mba"],
  ])("clears the saved %s detail before submitting a switch to %s", async (detail, next) => {
    const fetch = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetch);
    render(<ProfileForm profile={{ ...profile, programCategory: "one_year_masters", programDetail: detail }} />);
    const select = screen.getByLabelText("Degree program");
    fireEvent.change(select, { target: { value: "Master of Accounting (MAcc)" } });
    fireEvent.change(select, { target: { value: next } });
    const programDetail = screen.getByLabelText(/Program detail/) as HTMLInputElement;
    expect(programDetail.value).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
    await screen.findByRole("status");
    expect(JSON.parse(fetch.mock.calls[0]?.[1].body)).toMatchObject({ programCategory: next, programDetail: "" });
  });

  it.each(["remote_mba", "weekend_mba"] as const)("preselects and saves an existing %s profile", async (programCategory) => {
    const fetch = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetch);
    render(<ProfileForm profile={{ ...profile, programCategory, programDetail: null }} />);
    expect((screen.getByLabelText("Degree program") as HTMLSelectElement).value).toBe(programCategory);
    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
    await screen.findByRole("status");
    expect(JSON.parse(fetch.mock.calls[0]?.[1].body)).toMatchObject({ programCategory });
  });

  it.each([
    { programCategory: "other_needs_review", programDetail: null },
    { programCategory: "one_year_masters", programDetail: "Unlisted degree" },
  ] as const)("saves unrelated edits without changing the legacy declaration %o", async (legacy) => {
    const fetch = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetch);
    render(<ProfileForm profile={{ ...profile, ...legacy }} />);
    expect((screen.getByLabelText("Degree program") as HTMLSelectElement).value).toBe("");
    expect(screen.getByRole("option", { name: "Keep current degree program" })).toBeDefined();
    fireEvent.change(screen.getByLabelText("Short bio"), { target: { value: "Updated bio" } });
    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
    await screen.findByRole("status");
    const body = JSON.parse(fetch.mock.calls[0]?.[1].body);
    expect(body).toMatchObject({ bio: "Updated bio" });
    expect(body).not.toHaveProperty("programCategory");
    expect(body).not.toHaveProperty("programDetail");
  });

  it("keeps custom detail when trying a named option and switching back", () => {
    render(<ProfileForm profile={profile} />);
    const select = screen.getByLabelText("Degree program");
    const detail = screen.getByLabelText(/Program detail/) as HTMLInputElement;
    fireEvent.change(detail, { target: { value: "Evening MBA" } });
    fireEvent.change(select, { target: { value: "Master of Management (MM)" } });
    fireEvent.change(select, { target: { value: "mba" } });
    expect(detail.value).toBe("Evening MBA");
  });
});
