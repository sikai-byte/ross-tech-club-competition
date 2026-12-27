import { mutateItem } from "@/lib/content/organizer-api";

export function POST(request: Request) {
  return mutateItem("faq_items", "POST", request);
}
