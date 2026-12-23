// POST /api/admin/titles/{slug}/subtitles  - upload ONE subtitle file (multipart/form-data)
//   file=@Movie.S01E02.Sinhala.srt   (required)
//   season, episode                   (TV only; detected from the file name if omitted)
//   release, translator               (optional)
// Auth: Authorization: Bearer <ADMIN_API_KEY>
//
// A file name can only exist once per film (movies) or per episode (TV series).
// Uploading the same name again returns 409 Conflict.
import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { episodeSlug, parseEpisode } from "@/lib/format";
import { adminDb, assertSlug, FieldValue, handle, HttpError, json, requireAdmin, touchSearchEntry, revalidateTitle } from "@/lib/server/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 900 * 1024; // Firestore documents are limited to 1 MiB
const ALLOWED = /\.(srt|vtt|ass|ssa|sub|txt)$/i;

function optInt(v: FormDataEntryValue | null, field: string): number | undefined {
  if (v == null || v === "") return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 9999) throw new HttpError(400, `"${field}" must be a whole number`);
  return n;
}

/** Same title + episode + file name (case-insensitive) => same document id. */
function subtitleId(slug: string, season: number | null, episode: number | null, fileName: string) {
  const key = `${slug}|${season ?? ""}|${episode ?? ""}|${fileName.trim().toLowerCase()}`;
  return createHash("sha256").update(key).digest("hex").slice(0, 32);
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
    throw new HttpError(400, "Send the file as multipart/form-data (curl -F file=@name.srt)");
  }
  const files = form.getAll("file");
  if (files.length !== 1 || !(files[0] instanceof File)) {
    throw new HttpError(400, 'Send exactly one "file" per request');
  }
  const file = files[0];
  const fileName = file.name.trim().slice(0, 200);
  if (!ALLOWED.test(fileName)) throw new HttpError(400, "File must be .srt, .vtt, .ass, .ssa, .sub or .txt");
  if (file.size === 0) throw new HttpError(400, "File is empty");
  if (file.size > MAX_BYTES) throw new HttpError(413, "File is larger than 900 KB");

  const isTv = title.data()?.type === "tv";
  const detected = parseEpisode(fileName);
  const season = isTv ? optInt(form.get("season"), "season") ?? detected.season : null;
  const episode = isTv ? optInt(form.get("episode"), "episode") ?? detected.episode : null;
  if (isTv && (season == null || episode == null)) {
    throw new HttpError(400, "TV series need season and episode (pass them, or name the file like Show.S01E02.srt)");
  }

  // Duplicate check, also covering files uploaded earlier from the /admin page (random ids).
  // TV: only this episode's files are read, not the whole series, on every upload.
  let sameSlot = db.collection("subtitles").where("titleSlug", "==", slug);
  if (isTv) sameSlot = sameSlot.where("season", "==", season).where("episode", "==", episode);
  const existing = await sameSlot.get();
  const dup = existing.docs.find((d) => {
    const s = d.data();
    return (
      String(s.fileName ?? "").trim().toLowerCase() === fileName.toLowerCase() &&
      (s.season ?? null) === season &&
      (s.episode ?? null) === episode
    );
  });
  const where = isTv ? `S${season}E${episode} of "${slug}"` : `"${slug}"`;
  if (dup) throw new HttpError(409, `"${fileName}" already exists for ${where} (id ${dup.id})`);

  const content = (await file.text()).replace(/^﻿/, "");
  const now = Date.now();
  const id = subtitleId(slug, season, episode, fileName);
  const meta = Object.fromEntries(
    Object.entries({
      titleSlug: slug,
      season,
      episode,
      release: String(form.get("release") ?? "").trim().slice(0, 200),
      fileName,
      translator: String(form.get("translator") ?? "").trim().slice(0, 100) || undefined,
      size: Buffer.byteLength(content),
      downloads: 0,
      createdAt: now,
    }).filter(([, v]) => v !== undefined),
  );

  // create() fails if the id already exists, so two simultaneous uploads of the
  // same file can't both succeed.
  const batch = db.batch();
  batch.create(db.doc(`subtitles/${id}`), meta);
  batch.set(db.doc(`subtitleContents/${id}`), { titleSlug: slug, content });
  batch.update(titleRef, { subtitleCount: FieldValue.increment(1), updatedAt: now });
  try {
    await batch.commit();
  } catch (err) {
    if ((err as { code?: number }).code === 6 /* ALREADY_EXISTS */) {
      throw new HttpError(409, `"${fileName}" already exists for ${where}`);
    }
    throw err;
  }
  await touchSearchEntry(slug, now, episodeSlug(season, episode));

  // Pages are only rebuilt on changes like this one (no timed refresh): the title page and its
  // episode pages, the home page, its categories and the sitemap.
  revalidatePath("/");
  revalidateTitle(slug);
  for (const c of (title.data()?.categories ?? []) as string[]) revalidatePath(`/category/${c}`);
  revalidatePath("/sitemap.xml");

  return json({ status: "created", id, ...meta }, 201);
});
