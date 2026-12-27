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
  it("lists all four Ross master's programs alongside the existing choices", () => {
    render(<ProfileForm profile={profile} onboarding synthetic />);
    for (const name of [
      "MBA",
      "Master of Management (MM)",
      "Master of Accounting (MAcc)",
      "Master of Supply Chain Management (MSCM)",
      "Master of Business Analytics (MBAn)",
      "One-year master's (not listed)",
      "Other / needs review",
    ]) {
      expect(screen.getByRole("option", { name })).toBeDefined();
    }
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
    ["Master of Management", "one_year_masters"],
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
