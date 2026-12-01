// Uploads every subtitle file in a folder to one film / TV series - one API request per file.
//
// Usage:
//   npm run upload-subs -- <slug> <folder> [--site https://your-site] [--release 1080p.BluRay] [--translator "Name"]
// Examples:
//   npm run upload-subs -- leo-2023 "C:\Users\PC\Documents\subtitle\new\leo\subs"
//   npm run upload-subs -- breaking-bad-2008 "D:\subs\bb\s01" --site https://sinhala-subtitle.vercel.app
//
// TV series: season/episode are read from file names like Show.S01E02.srt.
// Files that already exist for that film/episode are skipped (409) - safe to run again.
// Reads ADMIN_API_KEY from .env.local (or the ADMIN_API_KEY environment variable).

import { existsSync, openAsBlob, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";

const ALLOWED = /\.(srt|vtt|ass|ssa|sub|txt)$/i;

// --- arguments --------------------------------------------------------------
const args = process.argv.slice(2);
const opts = {};
const positional = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith("--")) opts[args[i].slice(2)] = args[++i];
  else positional.push(args[i]);
}
const [slug, folder] = positional;
if (!slug || !folder) {
  console.error('Usage: npm run upload-subs -- <slug> <folder> [--site URL] [--release X] [--translator "Name"]');
  process.exit(1);
}
if (!existsSync(folder) || !statSync(folder).isDirectory()) {
  console.error(`Folder not found: ${folder}`);
  process.exit(1);
}

let key = process.env.ADMIN_API_KEY;
if (!key) {
  const envFile = new URL("../.env.local", import.meta.url);
  key = existsSync(envFile) ? readFileSync(envFile, "utf8").match(/^ADMIN_API_KEY=(.+)$/m)?.[1]?.trim() : undefined;
}
if (!key) {
  console.error("ADMIN_API_KEY not found (set it in .env.local or as an environment variable).");
  process.exit(1);
}

const site = (opts.site ?? "http://localhost:3000").replace(/\/$/, "");
const endpoint = `${site}/api/admin/titles/${encodeURIComponent(slug)}/subtitles`;

// --- upload -----------------------------------------------------------------
const files = readdirSync(folder)
  .filter((f) => ALLOWED.test(f) && statSync(join(folder, f)).isFile())
  .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

if (!files.length) {
  console.error(`No subtitle files (.srt .vtt .ass .ssa .sub .txt) in ${folder}`);
  process.exit(1);
}
console.log(`Uploading ${files.length} file(s) to ${endpoint}\n`);

const counts = { created: 0, skipped: 0, failed: 0 };
for (const name of files) {
  const form = new FormData();
  form.append("file", await openAsBlob(join(folder, name)), basename(name));
  if (opts.release) form.append("release", opts.release);
  if (opts.translator) form.append("translator", opts.translator);
  if (opts.season) form.append("season", opts.season);

  let status = 0;
  let body = {};
  try {
    const res = await fetch(endpoint, { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form });
    status = res.status;
    body = await res.json().catch(() => ({}));
  } catch (err) {
    body = { error: err.message };
  }

  if (status === 201) {
    counts.created++;
    const ep = body.episode != null ? ` S${String(body.season).padStart(2, "0")}E${String(body.episode).padStart(2, "0")}` : "";
    console.log(`  ✓ created  ${name}${ep}`);
  } else if (status === 409) {
    counts.skipped++;
    console.log(`  - skipped  ${name} (already uploaded)`);
  } else {
    counts.failed++;
    console.log(`  ✗ failed   ${name} → ${status || "network"} ${body.error ?? ""}`);
    if (status === 401 || status === 404) break; // wrong key / wrong slug: no point continuing
  }
}

console.log(`\nDone: ${counts.created} created, ${counts.skipped} skipped, ${counts.failed} failed.`);
process.exit(counts.failed ? 1 : 0);
