// POST /api/admin/titles/{slug}/poster  - upload a poster image (multipart/form-data, field "file")
// Stored in Firestore (posters/{slug}) because Firebase Storage needs the paid plan.
// The image is served from /poster/{slug}. Send JPEG/PNG/WebP up to 700 KB
// (scripts/sync-films.mjs resizes images automatically).
// Auth: Authorization: Bearer <ADMIN_API_KEY>
import { revalidatePath } from "next/cache";
import { adminDb, assertSlug, handle, HttpError, json, requireAdmin } from "@/lib/server/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 700 * 1024; // Firestore documents are limited to 1 MiB
const TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Content type from the file's magic bytes, or null when it isn't JPEG / PNG / WebP. */
function sniffImage(b: Buffer): string | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

export const POST = handle(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  requireAdmin(req);
  const slug = assertSlug((await ctx.params).slug);

  const db = adminDb();
  const titleRef = db.doc(`titles/${slug}`);
  const title = await titleRef.get();
  if (!title.exists) throw new HttpError(404, `Title "${slug}" not found - create it first`);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new HttpError(400, "Send the image as multipart/form-data (curl -F file=@poster.jpg)");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError(400, '"file" is required');
  if (!TYPES.includes(file.type)) throw new HttpError(400, "Image must be JPEG, PNG or WebP");
  if (file.size > MAX_BYTES) throw new HttpError(413, "Image is larger than 700 KB - resize it first");

  // The declared type comes from the client: check the real bytes too, so nothing but an image
  // (e.g. HTML or SVG with script) is ever served from /poster/ on this site's origin.
  const data = Buffer.from(await file.arrayBuffer());
  const contentType = sniffImage(data);
  if (!contentType) throw new HttpError(400, "File is not a valid JPEG, PNG or WebP image");

  const now = Date.now();
  const poster = `/poster/${slug}?v=${now}`;
  await db.doc(`posters/${slug}`).set({
    data,
    contentType,
    updatedAt: now,
  });
  await titleRef.update({ poster, updatedAt: now });

  const idx = db.doc("meta/searchIndex");
  await db.runTransaction(async (tx) => {
    const items = ((await tx.get(idx)).data()?.items ?? []) as { slug: string }[];
    tx.set(idx, { items: items.map((i) => (i.slug === slug ? { ...i, poster, updatedAt: now } : i)) });
  });

  revalidatePath("/");
  revalidatePath(`/subtitle/${slug}`, "layout");
  for (const c of (title.data()?.categories ?? []) as string[]) revalidatePath(`/category/${c}`);

  return json({ status: "uploaded", slug, poster, size: file.size }, 201);
});
