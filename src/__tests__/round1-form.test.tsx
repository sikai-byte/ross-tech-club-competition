import { fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { Round1Form } from "@/components/round1/form";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

it("keeps unhydrated review form submissions out of the URL", () => {
  const page = document.createElement("div");
  page.innerHTML = renderToStaticMarkup(<Round1Form role="judge" action="draft_review">
    <textarea name="notes" defaultValue="Private review notes" />
  </Round1Form>);
  expect(page.querySelector("form")?.method).toBe("post");
});

it("clears the participant's confirmation when they choose a replacement file", () => {
  render(<Round1Form role="participant" action="submit_paper">
    <label>Paper <input type="file" name="file" /></label>
    <label>Confirm anonymity <input type="checkbox" name="anonymity_confirmed" required /></label>
  </Round1Form>);
  const confirmation = screen.getByRole<HTMLInputElement>("checkbox", { name: "Confirm anonymity" });
  fireEvent.click(confirmation);
  expect(confirmation.checked).toBe(true);
  fireEvent.change(screen.getByLabelText("Paper"), { target: { files: [new File(["replacement"], "paper.pdf")] } });
  expect(confirmation.checked).toBe(false);
});
