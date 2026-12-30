// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { IntroToDevinGuide } from "@/components/intro-to-devin-guide";

afterEach(cleanup);

describe("IntroToDevinGuide", () => {
  it("embeds the 2027 walkthrough video", () => {
    render(<IntroToDevinGuide />);

    expect(
      screen.getByTitle("What's New in Devin · 2027 End-to-End Walkthrough").getAttribute("src")
    ).toBe("https://www.youtube-nocookie.com/embed/SohplxyWQ-Q");
  });

  it("links Devin Workshop and the official docs", () => {
    render(<IntroToDevinGuide />);

    expect(screen.getByRole("link", { name: /Devin Workshop \(55 Labs\)/i }).getAttribute("href")).toBe(
      "https://www.devinworkshop.dev/"
    );
    expect(screen.getByRole("link", { name: /Official Devin Docs/i }).getAttribute("href")).toBe(
      "https://docs.devin.ai/get-started/first-run"
    );
  });
});
