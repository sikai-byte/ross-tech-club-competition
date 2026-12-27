import { mutateItem, type ItemRouteContext } from "@/lib/content/organizer-api";

export function PATCH(request: Request, context: ItemRouteContext) {
  return mutateItem("sponsors", "PATCH", request, context);
}

export function DELETE(request: Request, context: ItemRouteContext) {
  return mutateItem("sponsors", "DELETE", request, context);
}
