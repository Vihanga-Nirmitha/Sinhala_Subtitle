// IMDb ratings from IMDb's official daily dataset (https://datasets.imdbws.com/title.ratings.tsv.gz,
// free for personal / non-commercial use). IMDb pages block automated reads; this file doesn't.
//
//   node scripts/imdb-ratings.mjs get tt0103772 tt0115736        -> {"tt0103772":{"rating":7,"votes":...}}
//   node scripts/imdb-ratings.mjs backfill --site https://sinhala-subtitle.vercel.app [--dry-run]
//        sets "imdbRating" in every old\<film>\film.json that has an imdbId and updates the site
//
// The dataset is cached for 24 h in node_modules/.cache/.

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

const URL_RATINGS = "https://datasets.imdbws.com/title.ratings.tsv.gz";
const CACHE = fileURLToPath(new URL("../node_modules/.cache/imdb-title-ratings.tsv.gz", import.meta.url));
const OLD = "C:\\Users\\PC\\Documents\\subtitle\\old";

const argv = process.argv.slice(2);
const opt = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : def;
};

async function loadRatings() {
  const fresh = existsSync(CACHE) && Date.now() - statSync(CACHE).mtimeMs < 24 * 3600 * 1000;
  if (!fresh) {
    const res = await fetch(URL_RATINGS);
    if (!res.ok) throw new Error(`IMDb dataset download failed: ${res.status}`);
    mkdirSync(dirname(CACHE), { recursive: true });
    writeFileSync(CACHE, Buffer.from(await res.arrayBuffer()));
  }
  const map = new Map();
  for (const line of gunzipSync(readFileSync(CACHE)).toString("utf8").split("\n")) {
    const [id, rating, votes] = line.split("\t");
    if (id?.startsWith("tt")) map.set(id, { rating: Number(rating), votes: Number(votes) });
  }
  return map;
}

const [cmd] = argv;
if (cmd === "get") {
  const ids = argv.slice(1).filter((a) => /^tt\d+$/.test(a));
  if (!ids.length) {
    console.error('usage: get <tt id> [...]');
    process.exit(1);
  }
  const map = await loadRatings();
  console.log(JSON.stringify(Object.fromEntries(ids.map((id) => [id, map.get(id) ?? null]))));
} else if (cmd === "backfill") {
  const SITE = (opt("site", "http://localhost:3000") ?? "").replace(/\/$/, "");
  const DRY = argv.includes("--dry-run");
  let KEY = process.env.ADMIN_API_KEY;
  const envFile = new URL("../.env.local", import.meta.url);
  if (!KEY && existsSync(envFile)) KEY = readFileSync(envFile, "utf8").match(/^ADMIN_API_KEY=(.+)$/m)?.[1]?.trim();
  if (!KEY && !DRY) {
    console.error("ADMIN_API_KEY not found (.env.local or environment).");
    process.exit(1);
  }
  const map = await loadRatings();
  let updated = 0, same = 0, missing = 0, failed = 0;
  for (const name of readdirSync(OLD)) {
    const file = join(OLD, name, "film.json");
    if (!existsSync(file)) continue;
    const meta = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    const r = meta.imdbId ? map.get(meta.imdbId) : undefined;
    if (!r || !meta.slug) {
      missing++;
      console.log(`  - ${name}: ${meta.imdbId ? "no rating on IMDb yet" : "no imdbId"}`);
      continue;
    }
    if (meta.imdbRating === r.rating) {
      same++;
      continue;
    }
    if (DRY) {
      console.log(`  ~ ${name}: ${meta.imdbRating ?? "none"} -> ${r.rating} (dry run)`);
      updated++;
      continue;
    }
    const { release, translator, ...fields } = meta; // same fields sync-films sends
    const res = await fetch(`${SITE}/api/admin/titles`, {
      method: "POST",
      headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ ...fields, imdbRating: r.rating }),
    });
    if (res.ok) {
      writeFileSync(file, JSON.stringify({ ...meta, imdbRating: r.rating }, null, 2) + "\n", "utf8");
      updated++;
      console.log(`  ✓ ${name}: IMDb ${r.rating} (${r.votes.toLocaleString()} votes)`);
    } else {
      failed++;
      console.log(`  ✗ ${name}: ${res.status} ${(await res.text()).slice(0, 150)}`);
    }
  }
  console.log(`Done: ${updated} updated, ${same} already right, ${missing} without rating, ${failed} failed`);
  process.exit(failed ? 1 : 0);
} else {
  console.error("commands: get <tt id...> | backfill --site URL [--dry-run]");
  process.exit(1);
}
