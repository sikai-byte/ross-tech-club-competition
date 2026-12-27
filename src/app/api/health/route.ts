import { NextResponse } from "next/server";
import { isServerSupabaseConfigured } from "@/lib/supabase/server";
import { getFeatureFlags } from "@/lib/config/feature-flags";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    release: "R0",
    supabaseConfigured: isServerSupabaseConfigured(),
    features: getFeatureFlags(),
  });
}
