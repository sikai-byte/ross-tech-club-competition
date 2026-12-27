import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DemoPreview } from "@/components/demo-preview";

describe("DemoPreview", () => {
  it("renders synthetic preview disclaimer and switches across Student, Teams, and Organizer views", () => {
    render(<DemoPreview />);

    expect(screen.getByText(/Interactive Review Demo \(Synthetic Data Only\)/i)).toBeTruthy();
    expect(screen.getByText(/Alex Rivera/i)).toBeTruthy();

    // Switch to Teams & Finder tab and test composition toggle
    fireEvent.click(screen.getByRole("tab", { name: /Teams & Finder/i }));
    expect(screen.getByText(/4-Person Team Eligibility & Roster Checker/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /1 MBA \+ 3 Master's \(Blocked\)/i }));
    expect(screen.getByText(/Ineligible composition/i)).toBeTruthy();

    // Switch to Organizer View tab
    fireEvent.click(screen.getByRole("tab", { name: /Organizer View/i }));
    expect(screen.getByText(/Organizer Team Roster \(Synthetic\)/i)).toBeTruthy();
    expect(screen.getByText(/TOTP MFA \(aal2\) Required/i)).toBeTruthy();
  });
});
