// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import { FinalsForm } from "@/components/finals/form";

describe("Finals UI", () => {
  it("submits to /api/finals/{role} using the clicked submitter button action", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));

    render(
      <FinalsForm role="judge" action="draft_review">
        <input type="hidden" name="id" value="11111111-1111-4111-8111-111111111111" />
        <button type="submit">Save draft</button>
        <button type="submit" value="submit_review">
          Submit and lock
        </button>
      </FinalsForm>
    );

    fireEvent.click(screen.getByRole("button", { name: "Submit and lock" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Saved."));
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/finals/judge",
      expect.objectContaining({ method: "POST", body: expect.any(FormData) })
    );
    const body = fetchSpy.mock.calls[0]![1]!.body as FormData;
    expect(body.get("action")).toBe("submit_review");
    expect(refresh).toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("does not display a Captain label anywhere in the organizer finals view", () => {
    const organizerFinalsSource = readFileSync(
      path.resolve(__dirname, "../app/organizer/(dashboard)/finals/page.tsx"),
      "utf8"
    );
    expect(organizerFinalsSource.toLowerCase()).not.toContain("captain");
  });
});
