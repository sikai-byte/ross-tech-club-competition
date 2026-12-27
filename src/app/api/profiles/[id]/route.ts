import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { loadOwnProfile } from "@/lib/data/profile";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  if ((await params).id !== ctx.userId) {
    return NextResponse.json({
      error: "forbidden",
      message: "You are not authorized to access another user's private profile.",
    }, { status: 403 });
  }

  try {
    const profile = await loadOwnProfile(ctx);
    if (!profile) return NextResponse.json({ error: "profile_not_found" }, { status: 404 });
    return NextResponse.json({ profile });
  } catch {
    return NextResponse.json({ error: "profile_unavailable" }, { status: 503 });
  }
}
