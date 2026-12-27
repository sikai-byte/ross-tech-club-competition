import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { loadOwnProfile, mapProfile, PROFILE_COLUMNS } from "@/lib/data/profile";
import { profileEditSchema } from "@/lib/domain/profile";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  try {
    const profile = await loadOwnProfile(ctx);
    if (!profile) return NextResponse.json({ error: "profile_not_found" }, { status: 404 });
    return NextResponse.json({ profile });
  } catch {
    return NextResponse.json({ error: "profile_unavailable" }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const parsed = profileEditSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const { fieldErrors } = parsed.error.flatten();
    return NextResponse.json(
      { error: "invalid_profile", message: "Check your profile fields and try again.", fieldErrors },
      { status: 400 }
    );
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "profile_unavailable", message: "Profile changes require a configured database." },
      { status: 503 }
    );
  }

  const input = parsed.data;
  const fields = {
    full_name: input.fullName,
    ...(input.graduationYear !== undefined && { graduation_year: input.graduationYear }),
    ...(input.priorIndustry !== undefined && { prior_industry: input.priorIndustry || null }),
    ...(input.targetIndustry !== undefined && { target_industry: input.targetIndustry || null }),
    experience: input.experience || null,
    bio: input.bio || null,
    skills: input.skills,
    interests: input.interests,
    discoverable_opt_in: input.discoverableOptIn,
  };

  if (input.programCategory === undefined) {
    const { data, error } = await supabase.from("profiles").update(fields)
      .eq("id", ctx.userId).not("onboarding_completed_at", "is", null).not("program_category", "is", null)
      .select(PROFILE_COLUMNS).maybeSingle();
    if (error) return NextResponse.json({ error: "profile_save_failed" }, { status: 503 });
    if (!data) {
      return NextResponse.json({
        error: "invalid_profile",
        message: "Select a degree program to complete your profile.",
        fieldErrors: { programCategory: ["Select a degree program."] },
      }, { status: 400 });
    }
    return NextResponse.json({ profile: mapProfile(data) });
  }

  const declaration = { program_category: input.programCategory, program_detail: input.programDetail || null };
  let { data, error } = await supabase.from("profiles")
    .update({ ...fields, ...declaration, onboarding_completed_at: new Date().toISOString() })
    .eq("id", ctx.userId).is("onboarding_completed_at", null)
    .select(PROFILE_COLUMNS).maybeSingle();

  if (!error && !data) {
    ({ data, error } = await supabase.from("profiles").update({ ...fields, ...declaration })
      .eq("id", ctx.userId).select(PROFILE_COLUMNS).maybeSingle());
  }

  if (error?.message.startsWith("Your degree program cannot change")) {
    return NextResponse.json({ error: "program_locked", message: error.message }, { status: 409 });
  }
  if (error) return NextResponse.json({ error: "profile_save_failed" }, { status: 503 });
  if (!data) return NextResponse.json({ error: "profile_not_found" }, { status: 404 });
  return NextResponse.json({ profile: mapProfile(data) });
}
