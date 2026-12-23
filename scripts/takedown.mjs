// Takes a title down after a copyright (DMCA) notice, on the site and in the local folders.
//
//   node scripts/takedown.mjs <slug> [--notice URL] [--rightsholder NAME] [--reason TEXT] [--site URL] [--dry-run]
//
// 1. POST <site>/api/admin/titles/<slug>/takedown: deletes the title, its subtitles and poster, and
//    records takedowns/<slug> so the admin API refuses to add it (or its IMDb id) again.
// 2. Moves the title's folders out of old\, new\, english\ and english-done\ into takedowns\, with a
//    takedown.json, so sync-films can't upload it again. The scan and search-first skip titles in
//    takedowns\ (matched by IMDb id or folder name).
// Default --site is https://www.sinhalasubtitle.com.

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const argv = process.argv.slice(2);
const opt = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : def;
};
const slug = argv[0] && !argv[0].startsWith("--") ? argv[0] : null;
if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
  console.error("Usage: node scripts/takedown.mjs <slug> [--notice URL] [--rightsholder NAME] [--reason TEXT] [--site URL] [--dry-run]");
  process.exit(1);
}
const SITE = opt("site", "https://www.sinhalasubtitle.com").replace(/\/$/, "");
const DOCS = "C:\\Users\\PC\\Documents\\subtitle";
const AREAS = ["old", "new", "english", "english-done"];
const DRY = argv.includes("--dry-run");
const info = { notice: opt("notice"), rightsholder: opt("rightsholder"), reason: opt("reason") };

let KEY = process.env.ADMIN_API_KEY;
const envFile = new URL("../.env.local", import.meta.url);
if (!KEY && existsSync(envFile)) KEY = readFileSync(envFile, "utf8").match(/^ADMIN_API_KEY=(.+)$/m)?.[1]?.trim();
if (!KEY) {
  console.error("ADMIN_API_KEY is not set (env or .env.local)");
  process.exit(1);
}

// --- local folders of this title (film.json slug, or the slug built from title + year) ---------
const slugify = (s) =>
  s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const folders = [];
let imdbId = null;
for (const area of AREAS) {
  const dir = join(DOCS, area);
  if (!existsSync(dir)) continue;
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    if (!f.isDirectory()) continue;
    let meta = {};
    try {
      meta = JSON.parse(readFileSync(join(dir, f.name, "film.json"), "utf8"));
    } catch {}
    const guess = meta.slug ?? slugify(meta.title ? `${meta.title} ${meta.year ?? ""}` : f.name.replace(/[()]/g, ""));
    if (guess === slug) {
      folders.push({ area, name: f.name, path: join(dir, f.name) });
      imdbId ??= meta.imdbId ?? null;
    }
  }
}

console.log(`takedown ${slug}${imdbId ? ` (${imdbId})` : ""} on ${SITE}`);
console.log(folders.length ? folders.map((f) => `  local: ${f.area}\\${f.name}`).join("\n") : "  local: no folders found");
if (DRY) process.exit(0);

// --- 1. the site ----------------------------------------------------------------------------
const res = await fetch(`${SITE}/api/admin/titles/${encodeURIComponent(slug)}/takedown`, {
  method: "POST",
  headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify(Object.fromEntries(Object.entries(info).filter(([, v]) => v))),
});
const body = await res.json().catch(() => ({}));
console.log(`  site: ${res.status} ${JSON.stringify(body)}`);
if (!res.ok) process.exit(1);

// --- 2. local folders -----------------------------------------------------------------------
const dest = join(DOCS, "takedowns");
mkdirSync(dest, { recursive: true });
for (const f of folders) {
  let target = join(dest, f.area === "old" ? f.name : `${f.name} [${f.area}]`);
  for (let n = 2; existsSync(target); n++) target = join(dest, `${f.name} [${f.area} ${n}]`);
  renameSync(f.path, target);
  console.log(`  moved ${f.area}\\${f.name} -> takedowns\\${target.split("\\").pop()}`);
}
// One marker per title: the scan and search-first read it to skip the title.
const marker = join(dest, `${slug}.takedown.json`);
writeFileSync(marker, JSON.stringify({ slug, imdbId, ...info, removedAt: new Date().toISOString(), folders: folders.map((f) => `${f.area}\\${f.name}`) }, null, 2));
console.log(`  wrote takedowns\\${slug}.takedown.json`);
