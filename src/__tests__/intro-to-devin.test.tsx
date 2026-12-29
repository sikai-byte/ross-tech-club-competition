// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { IntroToDevinGuide } from "@/components/intro-to-devin-guide";

afterEach(cleanup);

describe("IntroToDevinGuide", () => {
  it("renders official Cognition videos and switches the embedded YouTube walkthrough", () => {
    render(<IntroToDevinGuide />);

    const initialFrame = screen.getByTitle("Setup & Creating Your First Session");
    expect(initialFrame.getAttribute("src")).toBe(
      "https://www.youtube-nocookie.com/embed/sVwnZp4Z0HQ"
    );

    fireEvent.click(screen.getByRole("tab", { name: /Testing, Computer Use & Devin Review/i }));

    const updatedFrame = screen.getByTitle("Testing, Computer Use & Devin Review");
    expect(updatedFrame.getAttribute("src")).toBe(
      "https://www.youtube-nocookie.com/embed/zijIGxFcwmw"
    );
    expect(screen.getByRole("link", { name: /Open on YouTube/i }).getAttribute("href")).toBe(
      "https://www.youtube.com/watch?v=zijIGxFcwmw"
    );
  });

  it("toggles vague vs specific prompts, switches templates, and tracks checklist progress", () => {
    render(<IntroToDevinGuide />);

    expect(screen.getByText(/Add a Team Progress view/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Vague prompt/i }));
    expect(
      screen.getByText(/Build a dashboard for our app and make it useful for users\./i)
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: /2\. Build a Vertical Slice/i }));
    expect(screen.getByText(/Run lint, typecheck, unit tests, and build/i)).toBeTruthy();

    expect(screen.getByText("0 of 5 completed")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: /Connect GitHub & select your team repository/i })
    );
    expect(screen.getByText("1 of 5 completed")).toBeTruthy();

    expect(screen.getByRole("link", { name: /Official Devin Docs/i }).getAttribute("href")).toBe(
      "https://docs.devin.ai/get-started/first-run"
    );
  });
});
