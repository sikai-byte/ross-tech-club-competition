import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import JudgeRound1Page from "@/app/judge/round1/page";

vi.mock("@/lib/round1/server", () => ({
  round1Page: async () => ({ db: { rpc: async () => ({ data: [] }) }, scope: {} }),
}));

it("lets a judge sign out even when they have no assignments", async () => {
  const html = renderToStaticMarkup(await JudgeRound1Page());
  expect(html).toContain("No active assignments.");
  expect(html).toContain("Sign out");
});
