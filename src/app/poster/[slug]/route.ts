// GET /poster/{slug}  - serves a poster uploaded through /api/admin/titles/{slug}/poster.
// URLs carry ?v=<timestamp>, so responses can be cached forever by browsers and the CDN.
import { adminDb, isValidSlug } from "@/lib/server/admin";

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  // This route reads with the Admin SDK (bypasses Firestore rules), so only ever posters/<slug>.
  if (!isValidSlug(slug)) return new Response("Not found", { status: 404 });
  try {
    const snap = await adminDb().doc(`posters/${slug}`).get();
    const data = snap.data();
    if (!data?.data) return new Response("Not found", { status: 404 });
    const bytes = new Uint8Array(data.data as Buffer);
    const type = String(data.contentType ?? "");
    return new Response(bytes, {
      headers: {
        "Content-Type": IMAGE_TYPES.has(type) ? type : "image/jpeg",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
      },
    });
  } catch (err) {
    console.error("[poster]", err);
    return new Response("Error", { status: 500 });
  }
}
