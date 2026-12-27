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
