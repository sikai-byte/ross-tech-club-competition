import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DemoPreview } from "@/components/demo-preview";

describe("DemoPreview", () => {
  it("renders synthetic preview disclaimer and switches across Student, Teams, Prompts, Judge Scoring, and Organizer views", () => {
    render(<DemoPreview />);

    expect(screen.getByText(/Interactive Review Demo \(Synthetic Data Only\)/i)).toBeTruthy();
    expect(screen.getByText(/Alex Rivera/i)).toBeTruthy();

    // Teams & Finder tab + composition toggle
    fireEvent.click(screen.getByRole("tab", { name: /Teams & Finder/i }));
    expect(screen.getByText(/4-Person Team Eligibility & Roster Checker/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /1 MBA \+ 3 Master's \(Blocked\)/i }));
    expect(screen.getByText(/Ineligible composition/i)).toBeTruthy();

    // Prompts tab + scheduled timer simulator
    fireEvent.click(screen.getByRole("tab", { name: /Prompts/i }));
    expect(screen.getByText(/Scheduled Prompt Release Simulator/i)).toBeTruthy();
    expect(screen.getByText(/Synthetic Prompt Placeholder — Round 1 Product Brief/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Round 1 & Round 2 Open/i }));
    expect(
      screen.getByText(/Synthetic Prompt Placeholder — Round 2 Finals Extension/i)
    ).toBeTruthy();

    // Judge Scoring tab: peer scores locked until own rubric submitted
    fireEvent.click(screen.getByRole("tab", { name: /Judge Scoring/i }));
    expect(
      screen.getByText(/Peer scores & comments are hidden until you submit/i)
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Submit My Rubric Scores/i }));
    expect(screen.getByText(/Submitted — Peer panel unlocked/i)).toBeTruthy();
    expect(screen.getByText(/Judge Deliberation Thread \(Judge-Only\)/i)).toBeTruthy();

    // Organizer View tab
    fireEvent.click(screen.getByRole("tab", { name: /Organizer/i }));
    expect(screen.getByText(/Organizer Team Roster \(Synthetic\)/i)).toBeTruthy();
    expect(screen.getByText(/TOTP MFA \(aal2\) Required/i)).toBeTruthy();
  });
});
