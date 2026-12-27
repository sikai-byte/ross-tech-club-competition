import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getAuthenticatedContext, SYNTHETIC_SIGN_OUT_COOKIE } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  if (ctx.synthetic) {
    (await cookies()).set(SYNTHETIC_SIGN_OUT_COOKIE, "1", { httpOnly: true, sameSite: "lax", path: "/" });
  } else {
    const supabase = await createServerSupabaseClient();
    if (!supabase) return NextResponse.json({ error: "auth_not_configured" }, { status: 503 });

    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) return NextResponse.json({ error: "sign_out_failed" }, { status: 503 });
  }

  return NextResponse.json({ signedOut: true });
}
