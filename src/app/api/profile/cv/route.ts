import { NextResponse } from "next/server";
import { z } from "zod";
import { evaluateRoleAccess } from "@/lib/auth/policy";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { CV_BUCKET, CV_MAX_BYTES } from "@/lib/config/cv";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const userIdSchema = z.string().uuid();

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

function cvPath(userId: string) {
  return `${userId}/cv.pdf`;
}

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return failure("unauthenticated", 401);

  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && Number(contentLength) > CV_MAX_BYTES + 256 * 1024) {
    return failure("payload_too_large", 413);
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string" || !file.size || file.size > CV_MAX_BYTES || file.type !== "application/pdf"
    || await file.slice(0, 5).text() !== "%PDF-") {
    return failure("invalid_cv_pdf", 400);
  }

  const supabase = await createServerSupabaseClient();
  const admin = createServiceRoleSupabaseClient();
  if (!supabase || !admin || ctx.synthetic) return failure("cv_unavailable", 503);

  const { data: profile, error: profileError } = await supabase.from("profiles")
    .select("id").eq("id", ctx.userId).maybeSingle();
  if (profileError) return failure("cv_unavailable", 503);
  if (!profile) return failure("profile_not_found", 404);

  const path = cvPath(ctx.userId);
  const { error: uploadError } = await admin.storage.from(CV_BUCKET)
    .upload(path, file, { upsert: true, contentType: "application/pdf" });
  if (uploadError) return failure("cv_upload_failed", 503);

  const cvFilename = file.name.slice(0, 255);
  const cvUploadedAt = new Date().toISOString();
  const { data, error } = await supabase.from("profiles")
    .update({ cv_storage_path: path, cv_filename: cvFilename, cv_uploaded_at: cvUploadedAt })
    .eq("id", ctx.userId).select("id").maybeSingle();
  if (error || !data) return failure("cv_save_failed", 503);

  return NextResponse.json({ cvFilename, cvUploadedAt });
}

export async function GET(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return failure("unauthenticated", 401);

  const target = new URL(request.url).searchParams.get("userId") ?? ctx.userId;
  if (target !== ctx.userId) {
    const access = evaluateRoleAccess({
      isAuthenticated: true, activeRoles: ctx.roles, requiredRole: "organizer", mfaLevel: ctx.mfaLevel,
    });
    if (!access.allowed) return failure("forbidden", 403);
    if (!userIdSchema.safeParse(target).success) return failure("invalid_user_id", 400);
  }

  const supabase = await createServerSupabaseClient();
  const admin = createServiceRoleSupabaseClient();
  if (!supabase || !admin || ctx.synthetic) return failure("cv_unavailable", 503);

  const { data, error } = await supabase.from("profiles")
    .select("cv_storage_path").eq("id", target).maybeSingle();
  if (error) return failure("cv_unavailable", 503);
  const path = cvPath(target);
  if (data?.cv_storage_path !== path) return failure("cv_not_found", 404);

  const { data: signed, error: signingError } = await admin.storage.from(CV_BUCKET)
    .createSignedUrl(path, 60, { download: "cv.pdf" });
  if (signingError || !signed) return failure("cv_unavailable", 503);
  return NextResponse.json({ signedUrl: signed.signedUrl }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return failure("unauthenticated", 401);

  const supabase = await createServerSupabaseClient();
  const admin = createServiceRoleSupabaseClient();
  if (!supabase || !admin || ctx.synthetic) return failure("cv_unavailable", 503);

  const { error: storageError } = await admin.storage.from(CV_BUCKET).remove([cvPath(ctx.userId)]);
  if (storageError) return failure("cv_remove_failed", 503);

  const { error } = await supabase.from("profiles")
    .update({ cv_storage_path: null, cv_filename: null, cv_uploaded_at: null }).eq("id", ctx.userId);
  if (error) return failure("cv_remove_failed", 503);
  return NextResponse.json({ removed: true });
}
