// GET /poster/{slug}  - serves a poster uploaded through /api/admin/titles/{slug}/poster.
// URLs carry ?v=<timestamp>, so responses can be cached forever by browsers and the CDN.
import { adminDb } from "@/lib/server/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  try {
    const snap = await adminDb().doc(`posters/${slug}`).get();
    const data = snap.data();
    if (!data?.data) return new Response("Not found", { status: 404 });
    const bytes = new Uint8Array(data.data as Buffer);
    return new Response(bytes, {
      headers: {
        "Content-Type": String(data.contentType ?? "image/jpeg"),
        "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
      },
    });
  } catch (err) {
    console.error("[poster]", err);
    return new Response("Error", { status: 500 });
  }
}
