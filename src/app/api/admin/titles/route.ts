// POST /api/admin/titles  - add a film / TV series (or update it if the slug already exists)
// Auth: Authorization: Bearer <ADMIN_API_KEY>
import { revalidatePath } from "next/cache";
import { buildCategories, getCategory, LANGUAGES } from "@/lib/categories";
import { slugify } from "@/lib/format";
import { adminDb, assertNotTakenDown, handle, HttpError, json, requireAdmin, upsertSearchEntry } from "@/lib/server/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const str = (v: unknown, field: string, max = 300): string | undefined => {
  if (v == null || v === "") return undefined;
  if (typeof v !== "string") throw new HttpError(400, `"${field}" must be a string`);
  if (v.length > max) throw new HttpError(400, `"${field}" is too long (max ${max})`);
  return v.trim();
};

const num = (v: unknown, field: string, min: number, max: number): number | undefined => {
  if (v == null || v === "") return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new HttpError(400, `"${field}" must be a number ${min}-${max}`);
  return n;
};

const url = (v: unknown, field: string): string | undefined => {
  const s = str(v, field, 1000);
  if (s && !/^https:\/\//i.test(s)) throw new HttpError(400, `"${field}" must be an https:// URL`);
  return s;
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;

const names = (v: unknown, field: string, maxItems: number): string[] | undefined => {
  if (v == null || v === "") return undefined;
  const list = Array.isArray(v) ? v : String(v).split(",");
  const out = list.map((x) => str(x, field, 100)).filter((x): x is string => !!x).slice(0, maxItems);
  return out.length ? out : undefined;
};

const date = (v: unknown, field: string): string | undefined => {
  const s = str(v, field, 10);
  if (s && !DATE.test(s)) throw new HttpError(400, `"${field}" must be YYYY-MM-DD`);
  return s;
};

/** { "s01e03": { n: "Episode name", d: "2024-05-28" } } - at most 600 episodes. */
const episodeInfo = (v: unknown): Record<string, { n?: string; d?: string }> | undefined => {
  if (v == null) return undefined;
  if (typeof v !== "object" || Array.isArray(v)) throw new HttpError(400, '"episodeInfo" must be an object');
  const out: Record<string, { n?: string; d?: string }> = {};
  for (const [k, raw] of Object.entries(v as Record<string, unknown>).slice(0, 600)) {
    if (!/^s\d{2,3}e\d{2,4}$/.test(k) || !raw || typeof raw !== "object") throw new HttpError(400, `"episodeInfo.${k}" is invalid`);
    const r = raw as Record<string, unknown>;
    const e = Object.fromEntries(
      Object.entries({ n: str(r.n, `episodeInfo.${k}.n`, 150), d: date(r.d, `episodeInfo.${k}.d`) }).filter(([, x]) => x !== undefined),
    );
    if (Object.keys(e).length) out[k] = e;
  }
  return Object.keys(out).length ? out : undefined;
};

export const POST = handle(async (req: Request) => {
  requireAdmin(req);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    throw new HttpError(400, "Body must be JSON");
  }

  const title = str(body.title, "title", 200);
  if (!title) throw new HttpError(400, '"title" is required');

  const type = body.type ?? "movie";
  if (type !== "movie" && type !== "tv") throw new HttpError(400, '"type" must be "movie" or "tv"');

  const language = String(body.language ?? "english").toLowerCase();
  if (!getCategory(language) || !LANGUAGES.some((l) => l.slug === language)) {
    throw new HttpError(400, `"language" must be one of: ${LANGUAGES.map((l) => l.slug).join(", ")}`);
  }

  const year = num(body.year, "year", 1888, 2100);
  const genresRaw = body.genres ?? [];
  const genres = (Array.isArray(genresRaw) ? genresRaw : String(genresRaw).split(","))
    .map((g) => String(g).trim())
    .filter(Boolean)
    .slice(0, 10);
  const adult = body.adult === true;
  const anime = body.anime === true;

  const slug = slugify(str(body.slug, "slug", 100) ?? `${title} ${year ?? ""}`);
  if (!slug) throw new HttpError(400, "Could not build a slug from the title; pass \"slug\"");

  const fields = Object.fromEntries(
    Object.entries({
      type,
      title,
      titleSi: str(body.titleSi, "titleSi", 200),
      year,
      language,
      genres,
      adult,
      categories: buildCategories({ type, language, anime, adult }),
      poster: url(body.poster, "poster"),
      backdrop: url(body.backdrop, "backdrop"),
      description: str(body.description, "description", 5000) ?? "",
      imdbId: str(body.imdbId, "imdbId", 20),
      imdbRating: num(body.imdbRating, "imdbRating", 0, 10),
      runtime: str(body.runtime, "runtime", 20),
      director: names(body.director, "director", 5),
      cast: names(body.cast, "cast", 10),
      released: date(body.released, "released"),
      episodeInfo: episodeInfo(body.episodeInfo),
    }).filter(([, v]) => v !== undefined),
  );

  await assertNotTakenDown(slug, fields.imdbId as string | undefined);

  const db = adminDb();
  const ref = db.doc(`titles/${slug}`);
  const now = Date.now();
  const existing = await ref.get();
  if (existing.exists) {
    await ref.set({ ...fields, updatedAt: now }, { merge: true });
  } else {
    await ref.set({ ...fields, downloads: 0, subtitleCount: 0, createdAt: now, updatedAt: now });
  }

  await upsertSearchEntry(
    Object.fromEntries(
      Object.entries({ slug, title, titleSi: fields.titleSi, year, type, language, poster: fields.poster, adult, updatedAt: now })
        .filter(([, v]) => v !== undefined),
    ) as { slug: string },
  );

  // Show the change on the public site immediately instead of waiting for the cache.
  revalidatePath("/");
  revalidatePath(`/subtitle/${slug}`, "layout");
  for (const c of fields.categories as string[]) revalidatePath(`/category/${c}`);
  revalidatePath("/sitemap.xml");

  const origin = new URL(req.url).origin;
  return json(
    { status: existing.exists ? "updated" : "created", slug, url: `${origin}/subtitle/${slug}` },
    existing.exists ? 200 : 201,
  );
});
