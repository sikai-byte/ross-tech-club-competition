import { z } from "zod";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { safeFilename } from "@/lib/kickoff/model";
import { downloadKickoff, kickoffEnabled } from "@/lib/kickoff/server";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  if (!kickoffEnabled()) return new Response(null, { status: 404, headers });
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return new Response(null, { status: 404, headers });
  try {
    const material = await downloadKickoff(await getAuthenticatedContext(), id);
    if (!material) return new Response(null, { status: 404, headers });
    return new Response(Uint8Array.from(Buffer.from(material.content, "base64")), {
      headers: {
        ...headers,
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${safeFilename(material.filename)}"`,
      },
    });
  } catch {
    return new Response("Download unavailable. Please try again.", { status: 503, headers });
  }
}
