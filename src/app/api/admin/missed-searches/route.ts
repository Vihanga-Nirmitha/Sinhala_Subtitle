// Searches that found nothing (see src/lib/server/missedSearches.ts). Used by scripts/search-first.mjs.
// Auth: Authorization: Bearer <ADMIN_API_KEY>
//
//   GET    /api/admin/missed-searches                    -> { items: [{ id, text, count, firstAt, lastAt, imdbId?, ... }] }
//   PATCH  /api/admin/missed-searches  { updates: [{ id, imdbId?, title?, year?, type?, status? }] }
//   DELETE /api/admin/missed-searches  { ids: ["..."] }
import { adminDb, handle, HttpError, json, requireAdmin } from "@/lib/server/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COLLECTION = "missedSearches";
const STATUSES = new Set(["waiting", "theatre", "junk"]);
const isId = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{24}$/.test(v);

async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    return await req.json();
  } catch {
    throw new HttpError(400, "Body must be JSON");
  }
}

export const GET = handle(async (req: Request) => {
  requireAdmin(req);
  const snap = await adminDb().collection(COLLECTION).orderBy("lastAt", "desc").limit(2000).get();
  return json({ items: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
});

export const PATCH = handle(async (req: Request) => {
  requireAdmin(req);
  const updates = (await body(req)).updates;
  if (!Array.isArray(updates) || updates.length > 500) throw new HttpError(400, '"updates" must be an array (max 500)');
  const batch = adminDb().batch();
  for (const u of updates as Record<string, unknown>[]) {
    if (!isId(u.id)) throw new HttpError(400, "Invalid id");
    const data: Record<string, unknown> = {};
    if (u.imdbId !== undefined) {
      if (u.imdbId !== null && !(typeof u.imdbId === "string" && /^tt\d{5,10}$/.test(u.imdbId))) throw new HttpError(400, "Invalid imdbId");
      data.imdbId = u.imdbId;
    }
    if (u.title !== undefined) data.title = String(u.title).slice(0, 200);
    if (u.year !== undefined) data.year = u.year === null ? null : Number(u.year) || null;
    if (u.type !== undefined) {
      if (u.type !== "movie" && u.type !== "tv") throw new HttpError(400, 'type must be "movie" or "tv"');
      data.type = u.type;
    }
    if (u.status !== undefined) {
      if (!STATUSES.has(String(u.status))) throw new HttpError(400, "status must be waiting, theatre or junk");
      data.status = u.status;
    }
    batch.update(adminDb().collection(COLLECTION).doc(u.id), data);
  }
  await batch.commit();
  return json({ ok: true, updated: updates.length });
});

export const DELETE = handle(async (req: Request) => {
  requireAdmin(req);
  const ids = (await body(req)).ids;
  if (!Array.isArray(ids) || ids.length > 500 || !ids.every(isId)) throw new HttpError(400, '"ids" must be an array of ids (max 500)');
  const batch = adminDb().batch();
  for (const id of ids) batch.delete(adminDb().collection(COLLECTION).doc(id));
  await batch.commit();
  return json({ ok: true, deleted: ids.length });
});
