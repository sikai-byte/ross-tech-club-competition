import { mutateItem } from "@/lib/content/organizer-api";

export function POST(request: Request) {
  return mutateItem("milestones", "POST", request);
}
