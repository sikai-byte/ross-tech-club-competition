import { NextResponse, type NextRequest } from "next/server";
import { getFeatureFlags } from "@/lib/config/feature-flags";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (/^\/(?:showcase|organizer\/closeout|api\/closeout)(?:\/|$)/.test(pathname) &&
      !getFeatureFlags().closeoutWorkflowEnabled) {
    return new NextResponse("Not found.", { status: 404 });
  }
  return updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
