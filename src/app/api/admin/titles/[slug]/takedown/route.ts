// POST /api/admin/titles/{slug}/takedown  - remove a title after a copyright (DMCA) notice
//   {"notice": "https://lumendatabase.org/notices/...", "rightsholder": "...", "reason": "..."}  (all optional)
// Auth: Authorization: Bearer <ADMIN_API_KEY>
//
// Deletes the title, every subtitle file of it, its poster and its search index entry, then records
// takedowns/{slug} (with the IMDb id) so POST /api/admin/titles refuses it from then on (410 Gone).
// The page then returns 404 and drops out of the sitemap. Safe to call again: it only records the
// notice when the title is already gone.
import { revalidatePath } from "next/cache";
import type { DocumentReference } from "firebase-admin/firestore";
import { adminDb, assertSlug, handle, HttpError, json, requireAdmin } from "@/lib/server/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export const POST = handle(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  requireAdmin(req);
  const slug = assertSlug((await ctx.params).slug);

  let body: Record<string, unknown> = {};
  try {
    const raw = await req.text();
    if (raw.trim()) body = JSON.parse(raw);
  } catch {
    throw new HttpError(400, "Body must be JSON");
  }

  const db = adminDb();
  const titleRef = db.doc(`titles/${slug}`);
  const takedownRef = db.doc(`takedowns/${slug}`);
  const [title, previous] = await Promise.all([titleRef.get(), takedownRef.get()]);
  if (!title.exists && !previous.exists) throw new HttpError(404, `Title "${slug}" not found`);
  const t = title.data() ?? {};

  // Record the takedown first: if a delete below fails, a retry still finds it and nothing can re-add it.
  const now = Date.now();
  await takedownRef.set(
    Object.fromEntries(
      Object.entries({
        slug,
        title: t.title ?? previous.data()?.title,
        year: t.year ?? previous.data()?.year,
        imdbId: t.imdbId ?? previous.data()?.imdbId,
        notice: text(body.notice, 500) || previous.data()?.notice,
        rightsholder: text(body.rightsholder, 200) || previous.data()?.rightsholder,
        reason: text(body.reason, 1000) || previous.data()?.reason,
        removedAt: previous.data()?.removedAt ?? now,
        updatedAt: now,
      }).filter(([, v]) => v !== undefined && v !== ""),
    ),
  );

  // Subtitle metadata + contents (contents are found by id and by titleSlug, in case of strays).
  const [subs, contents] = await Promise.all([
    db.collection("subtitles").where("titleSlug", "==", slug).get(),
    db.collection("subtitleContents").where("titleSlug", "==", slug).get(),
  ]);
  const refs = new Map<string, DocumentReference>();
  for (const d of subs.docs) {
    refs.set(d.ref.path, d.ref);
    const c = db.doc(`subtitleContents/${d.id}`);
    refs.set(c.path, c);
  }
  for (const d of contents.docs) refs.set(d.ref.path, d.ref);
  refs.set(`posters/${slug}`, db.doc(`posters/${slug}`));
  refs.set(titleRef.path, titleRef);

  const all = [...refs.values()];
  for (let i = 0; i < all.length; i += 400) {
    const batch = db.batch();
    for (const r of all.slice(i, i + 400)) batch.delete(r);
    await batch.commit();
  }

  const idx = db.doc("meta/searchIndex");
  await db.runTransaction(async (tx) => {
    const items = ((await tx.get(idx)).data()?.items ?? []) as { slug: string }[];
    tx.set(idx, { items: items.filter((i) => i.slug !== slug) });
  });

  revalidatePath("/");
  revalidatePath(`/subtitle/${slug}`, "layout");
  for (const c of (t.categories ?? []) as string[]) revalidatePath(`/category/${c}`);
  revalidatePath("/category/[category]", "page");
  revalidatePath("/sitemap.xml");

  return json({ status: "taken down", slug, deletedSubtitles: subs.size, deletedDocs: all.length });
});
