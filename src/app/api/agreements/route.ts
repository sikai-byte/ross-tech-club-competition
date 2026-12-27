import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { loadAgreements } from "@/lib/data/agreements";

export async function GET() {
  try {
    return NextResponse.json(await loadAgreements(await getAuthenticatedContext()));
  } catch {
    return NextResponse.json({ error: "agreements_unavailable" }, { status: 503 });
  }
}
