// POST /api/admin/titles/{slug}/subtitles  - upload one subtitle file (multipart/form-data)
//   file=@Movie.S01E02.Sinhala.srt   (required)
//   season, episode                   (optional; detected from the file name if omitted)
//   release, translator               (optional)
// Auth: Authorization: Bearer <ADMIN_API_KEY>
import { revalidatePath } from "next/cache";
import { parseEpisode } from "@/lib/format";
import { adminDb, FieldValue, handle, HttpError, json, requireAdmin, touchSearchEntry } from "@/lib/server/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 900 * 1024; // Firestore documents are limited to 1 MiB
const ALLOWED = /\.(srt|vtt|ass|ssa|sub|txt)$/i;

function optInt(v: FormDataEntryValue | null, field: string): number | null | undefined {
  if (v == null || v === "") return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 9999) throw new HttpError(400, `"${field}" must be a whole number`);
  return n;
}

export const POST = handle(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  requireAdmin(req);
  const { slug } = await ctx.params;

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
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError(400, '"file" is required');
  if (!ALLOWED.test(file.name)) throw new HttpError(400, "File must be .srt, .vtt, .ass, .ssa, .sub or .txt");
  if (file.size === 0) throw new HttpError(400, "File is empty");
  if (file.size > MAX_BYTES) throw new HttpError(413, "File is larger than 900 KB");

  const content = (await file.text()).replace(/^﻿/, "");
  const detected = parseEpisode(file.name);
  const season = optInt(form.get("season"), "season") ?? detected.season;
  const episode = optInt(form.get("episode"), "episode") ?? detected.episode;
  const isTv = title.data()?.type === "tv";
  if (isTv && (season == null || episode == null)) {
    throw new HttpError(400, "TV series need season and episode (pass them, or name the file like Show.S01E02.srt)");
  }

  const now = Date.now();
  const subRef = db.collection("subtitles").doc();
  const meta = Object.fromEntries(
    Object.entries({
      titleSlug: slug,
      season: isTv ? season : null,
      episode: isTv ? episode : null,
      release: String(form.get("release") ?? "").trim().slice(0, 200),
      fileName: file.name.slice(0, 200),
      translator: String(form.get("translator") ?? "").trim().slice(0, 100) || undefined,
      size: Buffer.byteLength(content),
      downloads: 0,
      createdAt: now,
    }).filter(([, v]) => v !== undefined),
  );

  const batch = db.batch();
  batch.set(subRef, meta);
  batch.set(db.doc(`subtitleContents/${subRef.id}`), { titleSlug: slug, content });
  batch.update(titleRef, { subtitleCount: FieldValue.increment(1), updatedAt: now });
  await batch.commit();
  await touchSearchEntry(slug, now);

  revalidatePath("/");
  revalidatePath(`/subtitle/${slug}`);
  for (const c of (title.data()?.categories ?? []) as string[]) revalidatePath(`/category/${c}`);

  return json({ status: "created", id: subRef.id, ...meta }, 201);
});
