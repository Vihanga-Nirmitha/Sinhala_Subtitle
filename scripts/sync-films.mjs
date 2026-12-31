// Syncs film / TV series folders from a "new" folder to the website, then archives them in "old".
//
//   npm run sync-films -- [--new DIR] [--old DIR] [--site URL] [--only FOLDER] [--dry-run]
//
// Defaults: --new C:\Users\PC\Documents\subtitle\new  --old C:\Users\PC\Documents\subtitle\old  --site http://localhost:3000
//
// Folder layout:
//   new\<film>\film.json      details for the title API (title, year, type, language, description, ...)
//   new\<film>\poster.jpg     image directly inside the folder -> used as the poster
//   new\<film>\subs\*.srt     subtitle files (TV: name episodes like Show.S01E02.srt)
//
// For each folder in new\:
//   A) not in old\  -> create the title, upload the poster and every subtitle.
//                      All OK -> copy the folder to old\ and delete it from new\.
//   B) already in old\ (title exists) -> upload only subtitles not yet in old\<film>\subs,
//                      move each uploaded file into old\<film>\subs. A new image / film.json
//                      updates the poster / details. All OK -> delete the folder from new\.
// Uploaded titles are then removed from the search-first list (Firestore missedSearches + searchfirst.txt).
// After an upload to the live site, telegram.mjs posts to the Telegram channel (at most 5 a day; --no-telegram: not now).
// Anything that fails stays in new\ so the next run can retry. Nothing is deleted on failure.

import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, openAsBlob, readdirSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, copyFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { fetchDetails, mergeDetails } from "./title-details.mjs";

const SUB_EXT = /\.(srt|vtt|ass|ssa|sub|txt)$/i;
const IMG_EXT = /\.(jpe?g|png|webp)$/i;
const MAX_POSTER = 700 * 1024;

// --- options ----------------------------------------------------------------
const argv = process.argv.slice(2);
const opt = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : def;
};
const NEW = opt("new", "C:\\Users\\PC\\Documents\\subtitle\\new");
const OLD = opt("old", "C:\\Users\\PC\\Documents\\subtitle\\old");
const SITE = opt("site", "http://localhost:3000").replace(/\/$/, "");
const ONLY = opt("only");
const DRY = argv.includes("--dry-run");

let KEY = process.env.ADMIN_API_KEY;
const envFile = new URL("../.env.local", import.meta.url);
if (!KEY && existsSync(envFile)) KEY = readFileSync(envFile, "utf8").match(/^ADMIN_API_KEY=(.+)$/m)?.[1]?.trim();

// --- helpers ----------------------------------------------------------------
const log = (...a) => console.log(...a);
const isDir = (p) => existsSync(p) && statSync(p).isDirectory();
const files = (dir, re) =>
  isDir(dir)
    ? readdirSync(dir).filter((f) => re.test(f) && statSync(join(dir, f)).isFile()).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    : [];
const readJson = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8").replace(/^\uFEFF/, "")) : null);

function pickImage(dir) {
  const imgs = files(dir, IMG_EXT);
  return imgs.find((f) => /poster|banner|cover/i.test(f)) ?? imgs[0];
}

function releaseFromName(name) {
  return name.replace(SUB_EXT, "").replace(/[._ -]*(sinhala|sin|si)$/i, "");
}

function moveFile(from, to) {
  try {
    renameSync(from, to);
  } catch (err) {
    if (err.code !== "EXDEV") throw err;
    copyFileSync(from, to);
    unlinkSync(from);
  }
}

/** Every file under `src` exists under `dest` with the same size. */
function verifyCopy(src, dest) {
  for (const name of readdirSync(src)) {
    const s = join(src, name);
    const d = join(dest, name);
    if (!existsSync(d)) return false;
    if (statSync(s).isDirectory() ? !verifyCopy(s, d) : statSync(s).size !== statSync(d).size) return false;
  }
  return true;
}

async function api(path, init) {
  const res = await fetch(`${SITE}${path}`, { ...init, headers: { Authorization: `Bearer ${KEY}`, ...(init.headers ?? {}) } });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

async function postTitle(meta) {
  const { release, translator, ...fields } = meta; // sync-only fields are not sent to the title API
  return api("/api/admin/titles", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(fields),
  });
}

/** meta with director / cast / released / episodeInfo filled in; the same object when nothing new. */
async function withDetails(meta) {
  if (!meta?.imdbId) return meta;
  try {
    const next = mergeDetails(meta, await fetchDetails(meta.imdbId, meta.type));
    return JSON.stringify(next) === JSON.stringify(meta) ? meta : next;
  } catch (err) {
    log(`  ! details lookup failed: ${err?.message ?? err}`);
    return meta;
  }
}

async function postPoster(slug, imagePath) {
  let quality = 85;
  let buf;
  do {
    buf = await sharp(imagePath)
      .rotate()
      .resize({ width: 780, height: 1170, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality, mozjpeg: true })
      .toBuffer();
    quality -= 10;
  } while (buf.length > MAX_POSTER && quality > 30);
  const form = new FormData();
  form.append("file", new Blob([buf], { type: "image/jpeg" }), "poster.jpg");
  return api(`/api/admin/titles/${encodeURIComponent(slug)}/poster`, { method: "POST", body: form });
}

async function postSub(slug, path, name, meta) {
  const form = new FormData();
  form.append("file", await openAsBlob(path), name);
  form.append("release", meta?.release ?? releaseFromName(name));
  if (meta?.translator) form.append("translator", meta.translator);
  return api(`/api/admin/titles/${encodeURIComponent(slug)}/subtitles`, { method: "POST", body: form });
}

// --- per-folder work ----------------------------------------------------------
async function processNew(name, src, dest) {
  const r = { folder: name, mode: "new", status: "failed", slug: null, poster: null, subs: { created: [], skipped: [], failed: [] }, notes: [] };
  const metaPath = join(src, "film.json");
  let meta = readJson(metaPath);
  if (!meta?.title) {
    r.status = "needs-metadata";
    r.notes.push("film.json missing or has no \"title\"");
    log("  ! needs film.json (title, year, type, language, description) - skipped");
    return r;
  }
  const image = pickImage(src);
  const subs = files(join(src, "subs"), SUB_EXT);
  log(`  create title "${meta.title}"${meta.year ? ` (${meta.year})` : ""}, poster: ${image ?? "none"}, subtitles: ${subs.length}`);
  if (DRY) return { ...r, status: "dry-run", slug: meta.slug ?? null, poster: image ?? null, subs: { ...r.subs, created: subs } };

  // Director, cast, release date, episode names for the page (best effort; never blocks the upload).
  const details = await withDetails(meta);
  if (details !== meta) {
    meta = details;
    writeFileSync(metaPath, JSON.stringify(meta, null, 2) + "\n", "utf8");
  }

  const t = await postTitle(meta);
  if (t.status !== 200 && t.status !== 201) {
    r.notes.push(`title: ${t.status} ${t.body.error ?? ""}`);
    return r;
  }
  r.slug = t.body.slug;
  if (meta.slug !== r.slug) writeFileSync(metaPath, JSON.stringify({ ...meta, slug: r.slug }, null, 2) + "\n", "utf8");
  log(`  ✓ title ${t.body.status}: ${r.slug}`);

  let ok = true;
  if (image) {
    const p = await postPoster(r.slug, join(src, image));
    if (p.status === 201) {
      r.poster = image;
      log(`  ✓ poster ${image}`);
    } else {
      ok = false;
      r.notes.push(`poster: ${p.status} ${p.body.error ?? ""}`);
      log(`  ✗ poster ${image} → ${p.status} ${p.body.error ?? ""}`);
    }
  } else {
    r.notes.push("no image found in folder - title has no poster");
  }

  for (const f of subs) {
    const s = await postSub(r.slug, join(src, "subs", f), f, meta);
    if (s.status === 201) r.subs.created.push(f);
    else if (s.status === 409) r.subs.skipped.push(f);
    else {
      ok = false;
      r.subs.failed.push(`${f}: ${s.status} ${s.body.error ?? ""}`);
    }
    log(`  ${s.status === 201 ? "✓" : s.status === 409 ? "-" : "✗"} ${f} → ${s.status}${s.body.error ? ` ${s.body.error}` : ""}`);
  }

  if (!ok) {
    r.notes.push("left in new\\ because something failed - fix and run again");
    return r;
  }
  cpSync(src, dest, { recursive: true, errorOnExist: true, force: false });
  if (!verifyCopy(src, dest)) {
    r.notes.push("copy to old\\ could not be verified - new\\ folder kept");
    return r;
  }
  rmSync(src, { recursive: true, force: true });
  r.status = "created";
  log(`  ✓ copied to ${dest} and removed from new\\`);
  return r;
}

async function processExisting(name, src, dest) {
  const r = { folder: name, mode: "existing", status: "failed", slug: null, poster: null, subs: { created: [], skipped: [], failed: [], alreadyInOld: [] }, notes: [] };
  const newMeta = readJson(join(src, "film.json"));
  const oldMeta = readJson(join(dest, "film.json"));
  r.slug = oldMeta?.slug ?? newMeta?.slug ?? null;
  if (!r.slug) {
    r.notes.push("no slug in old\\<film>\\film.json - cannot tell which title this is");
    return r;
  }
  const oldSubs = new Set(files(join(dest, "subs"), SUB_EXT).map((f) => f.toLowerCase()));
  const all = files(join(src, "subs"), SUB_EXT);
  const fresh = all.filter((f) => !oldSubs.has(f.toLowerCase()));
  r.subs.alreadyInOld = all.filter((f) => oldSubs.has(f.toLowerCase()));
  const image = pickImage(src);
  const otherRoot = isDir(src) ? readdirSync(src).filter((f) => f !== "subs" && statSync(join(src, f)).isFile()) : [];

  log(`  title exists (${r.slug}): ${fresh.length} new subtitle(s), ${r.subs.alreadyInOld.length} already in old\\${image ? `, new image ${image}` : ""}${newMeta ? ", film.json update" : ""}`);
  if (DRY) return { ...r, status: "dry-run", poster: image ?? null, subs: { ...r.subs, created: fresh } };

  let ok = true;
  if (newMeta?.title) {
    const t = await postTitle({ ...oldMeta, ...newMeta, slug: r.slug });
    if (t.status === 200 || t.status === 201) log("  ✓ details updated from film.json");
    else {
      ok = false;
      r.notes.push(`title update: ${t.status} ${t.body.error ?? ""}`);
    }
  }
  if (image) {
    const p = await postPoster(r.slug, join(src, image));
    if (p.status === 201) {
      r.poster = image;
      log(`  ✓ poster updated from ${image}`);
    } else {
      ok = false;
      r.notes.push(`poster: ${p.status} ${p.body.error ?? ""}`);
    }
  }

  let meta = { ...oldMeta, ...newMeta };
  // New episodes of a series: refresh the episode names / air dates shown on the episode pages.
  let detailsChanged = false;
  if (meta.type === "tv" && fresh.length) {
    const next = await withDetails(meta);
    if (next !== meta) {
      const t = await postTitle({ ...next, slug: r.slug });
      if (t.status === 200 || t.status === 201) {
        meta = next;
        detailsChanged = true;
        log("  ✓ episode names / details refreshed");
      } else r.notes.push(`details refresh: ${t.status} ${t.body.error ?? ""} (subtitles still uploaded)`);
    }
  }
  mkdirSync(join(dest, "subs"), { recursive: true });
  for (const f of fresh) {
    const s = await postSub(r.slug, join(src, "subs", f), f, meta);
    if (s.status === 201 || s.status === 409) {
      (s.status === 201 ? r.subs.created : r.subs.skipped).push(f);
      moveFile(join(src, "subs", f), join(dest, "subs", f));
      log(`  ${s.status === 201 ? "✓" : "-"} ${f} → ${s.status}, moved to old\\`);
    } else {
      ok = false;
      r.subs.failed.push(`${f}: ${s.status} ${s.body.error ?? ""}`);
      log(`  ✗ ${f} → ${s.status} ${s.body.error ?? ""}`);
    }
  }

  if (!ok) {
    r.notes.push("new\\ folder kept because something failed - fix and run again");
    return r;
  }
  // Keep the latest image / film.json in old\ too.
  if (detailsChanged && !otherRoot.includes("film.json")) writeFileSync(join(dest, "film.json"), JSON.stringify({ ...meta, slug: r.slug }, null, 2) + "\n", "utf8");
  for (const f of otherRoot) {
    if (f === "film.json") writeFileSync(join(dest, f), JSON.stringify({ ...meta, slug: r.slug }, null, 2) + "\n", "utf8");
    else copyFileSync(join(src, f), join(dest, f));
  }
  rmSync(src, { recursive: true, force: true });
  r.status = fresh.length || image || newMeta ? "updated" : "nothing-new";
  log("  ✓ removed from new\\");
  return r;
}

// --- main ---------------------------------------------------------------------
if (!isDir(NEW)) {
  console.error(`"new" folder not found: ${NEW}`);
  process.exit(1);
}
if (!DRY) {
  if (!KEY) {
    console.error("ADMIN_API_KEY not found (.env.local or environment).");
    process.exit(1);
  }
  try {
    await fetch(SITE, { method: "HEAD" });
  } catch {
    console.error(`Site not reachable: ${SITE} (is "npm run dev" running?)`);
    process.exit(1);
  }
  mkdirSync(OLD, { recursive: true });
}

const folders = readdirSync(NEW).filter((f) => isDir(join(NEW, f)) && (!ONLY || f.toLowerCase() === ONLY.toLowerCase()));
log(`${DRY ? "[DRY RUN] " : ""}Scanning ${NEW} → ${folders.length} folder(s)  (site: ${SITE})\n`);

// Held folders are never uploaded: new\<film>\HOLD.txt (written by /convert-skill for a line that
// must be fixed first, or below for a blocked word) says why. Fix the file, delete HOLD.txt, run again.
const BLOCKLIST = new RegExp(
  readFileSync(new URL("./sinhala-blocklist.txt", import.meta.url), "utf8")
    .split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#")).join("|"),
  "u",
);
function holdReasons(src) {
  const reasons = [];
  const hold = join(src, "HOLD.txt");
  if (existsSync(hold)) reasons.push(readFileSync(hold, "utf8").trim() || "HOLD.txt");
  const subsDir = join(src, "subs");
  for (const f of files(subsDir, SUB_EXT)) {
    readFileSync(join(subsDir, f), "utf8").split(/\r?\n/).forEach((line, i) => {
      if (BLOCKLIST.test(line)) reasons.push(`${f} line ${i + 1}: blocked word (sinhala-blocklist.txt): ${line}`);
    });
  }
  return reasons;
}

const results = [];
for (const name of folders) {
  const src = join(NEW, name);
  const dest = join(OLD, name);
  log(`▶ ${name}  [${isDir(dest) ? "exists in old" : "new"}]`);
  const held = holdReasons(src);
  if (held.length) {
    if (!DRY && !existsSync(join(src, "HOLD.txt"))) writeFileSync(join(src, "HOLD.txt"), held.join("\n") + "\n", "utf8");
    for (const r of held) log(`  ⏸ held, not uploaded: ${r}`);
    results.push({ folder: name, status: "held", notes: held });
    log("");
    continue;
  }
  try {
    results.push(isDir(dest) ? await processExisting(name, src, dest) : await processNew(name, src, dest));
  } catch (err) {
    results.push({ folder: name, status: "failed", notes: [String(err?.message ?? err)] });
    log(`  ✗ ${err?.message ?? err}`);
  }
  log("");
}

// Visitors' requests for titles that are now on the site are done: drop them from Firestore and
// searchfirst.txt. Never fails the upload; the next "search-first.mjs export" removes any left over.
const uploadedIds = new Set();
let uploaded = 0;
for (const r of results) {
  const live = r.mode === "existing" ? ["updated", "nothing-new"].includes(r.status)
    : r.status === "created" && r.subs.created.length + r.subs.skipped.length > 0;
  if (!live) continue;
  if (r.status !== "nothing-new") uploaded++;
  try {
    const id = readJson(join(OLD, r.folder, "film.json"))?.imdbId;
    if (/^tt\d+$/.test(id ?? "")) uploadedIds.add(id);
  } catch {}
}
if (uploadedIds.size) {
  try {
    const script = fileURLToPath(new URL("./search-first.mjs", import.meta.url));
    const out = execFileSync(process.execPath, [script, "done", ...uploadedIds, "--site", SITE], { encoding: "utf8", timeout: 60000, stdio: ["ignore", "pipe", "pipe"] });
    log(`search-first: ${JSON.parse(out).documents} request(s) removed for the uploaded title(s)`);
  } catch (err) {
    log(`search-first: could not remove the finished requests (${String(err?.stderr || err?.message || err).trim()}); the next export does it`);
  }
}

// Telegram: the script itself keeps to 5 posts a day and never repeats a title. Never fails the upload.
if (!DRY && uploaded && SITE === "https://www.sinhalasubtitle.com" && !argv.includes("--no-telegram")) {
  try {
    const script = fileURLToPath(new URL("./telegram.mjs", import.meta.url));
    const out = execFileSync(process.execPath, [script, "--send", "--old", OLD], { encoding: "utf8", timeout: 400000, stdio: ["ignore", "pipe", "pipe"] });
    const sent = out.split("\n").filter((l) => l.startsWith("  sent: "));
    log(sent.length ? `telegram:\n${sent.join("\n")}` : "telegram: nothing to post (5 a day reached, or nothing new)");
  } catch (err) {
    log(`telegram: not everything was posted (${String(err?.stderr || err?.message || err).trim()})`);
  }
}

const failed = results.filter((r) => r.status === "failed" || r.status === "needs-metadata" || r.status === "held");
log(`Done: ${results.length - failed.length} ok, ${failed.length} need attention.`);
log("SUMMARY " + JSON.stringify(results));
process.exit(failed.length ? 1 : 0);
