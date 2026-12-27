import type { AuthenticatedContext } from "@/lib/auth/session";
import type { UserProfile } from "@/lib/domain/types";
import { SYNTHETIC_PROFILES } from "@/lib/dev/synthetic-fixtures";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const PROFILE_COLUMNS = "id, email, full_name, program_category, program_detail, graduation_year, prior_industry, target_industry, cv_filename, cv_uploaded_at, experience, bio, skills, interests, discoverable_opt_in, onboarding_completed_at";

export function mapProfile(row: {
  id: string;
  email: string;
  full_name: string;
  program_category: UserProfile["programCategory"];
  program_detail: string | null;
  graduation_year: number | null;
  prior_industry: string | null;
  target_industry: string | null;
  cv_filename: string | null;
  cv_uploaded_at: string | null;
  experience: string | null;
  bio: string | null;
  skills: string[];
  interests: string[];
  discoverable_opt_in: boolean;
  onboarding_completed_at: string | null;
}): UserProfile {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    programCategory: row.program_category,
    programDetail: row.program_detail,
    graduationYear: row.graduation_year,
    priorIndustry: row.prior_industry,
    targetIndustry: row.target_industry,
    cvFilename: row.cv_filename,
    cvUploadedAt: row.cv_uploaded_at,
    experience: row.experience,
    bio: row.bio,
    skills: row.skills,
    interests: row.interests,
    discoverableOptIn: row.discoverable_opt_in,
    onboardingCompletedAt: row.onboarding_completed_at,
  };
}

export async function loadOwnProfile(ctx: AuthenticatedContext): Promise<UserProfile | null> {
  if (ctx.synthetic) return SYNTHETIC_PROFILES[0] ?? null;

  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Profile storage is unavailable.");

  const { data, error } = await supabase.from("profiles")
    .select(PROFILE_COLUMNS).eq("id", ctx.userId).maybeSingle();
  if (error) throw new Error("Unable to load your profile.");
  return data ? mapProfile(data) : null;
}
