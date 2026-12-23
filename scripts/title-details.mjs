// Title details for the site pages: director, main cast, release date and (TV) episode names /
// air dates. Sources: Wikidata (free, CC0) by IMDb id, and TVmaze (free API) for TV series.
//
//   node scripts/title-details.mjs get tt12004706 [--tv]       -> JSON with the details found
//   node scripts/title-details.mjs backfill --site URL [--only FOLDER] [--force] [--dry-run]
//        fills director / cast / released (only when missing) and refreshes episodeInfo in every
//        old\<film>\film.json that has an imdbId, and updates the site (POST /api/admin/titles).
//        --force also re-sends titles whose details did not change (e.g. after editing film.json).
//
// sync-films.mjs imports fetchDetails() to fill new titles before they are created.

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const UA = "sinhala-subtitle-site/1.0 (title details; https://sinhala-subtitle.vercel.app)";
const DATE = /^\d{4}-\d{2}-\d{2}$/;

async function getJson(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
    if (res.status === 429) {
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      continue;
    }
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`${new URL(url).host}: HTTP ${res.status}`);
    return res.json();
  }
  throw new Error(`${new URL(url).host}: rate limited`);
}

const WD = "https://www.wikidata.org/w/api.php?format=json&origin=*";

/** Wikidata: director(s), cast in statement order (usually billing order), earliest release date. */
async function wikidata(imdbId) {
  const s = await getJson(`${WD}&action=query&list=search&srlimit=1&srsearch=${encodeURIComponent(`haswbstatement:P345=${imdbId}`)}`);
  const qid = s?.query?.search?.[0]?.title;
  if (!qid) return {};
  const e = (await getJson(`${WD}&action=wbgetentities&props=claims&ids=${qid}`))?.entities?.[qid];
  const claims = e?.claims ?? {};
  const ids = (p, max) =>
    (claims[p] ?? [])
      .filter((c) => c.rank !== "deprecated" && c.mainsnak?.datavalue?.value?.id)
      .map((c) => c.mainsnak.datavalue.value.id)
      .slice(0, max);
  const dirIds = ids("P57", 3);
  const castIds = ids("P161", 8);
  const want = [...new Set([...dirIds, ...castIds])];
  const labels = {};
  if (want.length) {
    // Many people only have the language-neutral "mul" label now, not an "en" one.
    const l = await getJson(`${WD}&action=wbgetentities&props=labels&languages=en|mul&ids=${want.join("|")}`);
    for (const [id, ent] of Object.entries(l?.entities ?? {})) {
      const label = ent.labels?.en?.value ?? ent.labels?.mul?.value;
      if (label) labels[id] = label;
    }
  }
  const dates = (claims.P577 ?? [])
    .filter((c) => c.rank !== "deprecated" && c.mainsnak?.datavalue?.value?.precision >= 11)
    .map((c) => c.mainsnak.datavalue.value.time.slice(1, 11))
    .filter((d) => DATE.test(d) && !d.endsWith("-00"))
    .sort();
  return {
    director: dirIds.map((id) => labels[id]).filter(Boolean),
    cast: castIds.map((id) => labels[id]).filter(Boolean),
    released: dates[0],
  };
}

const pad2 = (n) => String(n).padStart(2, "0");

/** TVmaze: premiere date, main cast and every episode's name / air date. */
async function tvmaze(imdbId) {
  const show = await getJson(`https://api.tvmaze.com/lookup/shows?imdb=${imdbId}`);
  if (!show?.id) return {};
  const [eps, cast] = await Promise.all([
    getJson(`https://api.tvmaze.com/shows/${show.id}/episodes`),
    getJson(`https://api.tvmaze.com/shows/${show.id}/cast`),
  ]);
  const episodeInfo = {};
  for (const ep of eps ?? []) {
    if (ep.season == null || ep.number == null) continue; // specials
    if (ep.season > 999 || ep.number > 9999) continue; // seasons numbered by year (e.g. Naruto 2002): no match with our SxxEyy files
    const name = String(ep.name ?? "").trim();
    const e = {};
    if (name && !/^(episode|chapter|ep\.?)\s*#?\d+$/i.test(name) && name.length <= 150) e.n = name;
    if (DATE.test(ep.airdate ?? "")) e.d = ep.airdate;
    if (Object.keys(e).length) episodeInfo[`s${pad2(ep.season)}e${pad2(ep.number)}`] = e;
  }
  return {
    released: DATE.test(show.premiered ?? "") ? show.premiered : undefined,
    cast: (cast ?? []).map((c) => c.person?.name).filter(Boolean).slice(0, 8),
    episodeInfo: Object.keys(episodeInfo).length ? episodeInfo : undefined,
  };
}

/** Details for one title. Never throws: a source that fails is just skipped. */
export async function fetchDetails(imdbId, type) {
  if (!/^tt\d+$/.test(imdbId ?? "")) return {};
  const [wd, tv] = await Promise.all([
    wikidata(imdbId).catch((e) => (console.error(`  ! wikidata ${imdbId}: ${e.message}`), {})),
    type === "tv" ? tvmaze(imdbId).catch((e) => (console.error(`  ! tvmaze ${imdbId}: ${e.message}`), {})) : {},
  ]);
  const out = {
    director: wd.director?.length ? wd.director : undefined,
    cast: wd.cast?.length ? wd.cast : tv.cast?.length ? tv.cast : undefined,
    released: type === "tv" ? tv.released ?? wd.released : wd.released,
    episodeInfo: tv.episodeInfo,
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}

/** meta + details: released only when missing, director / cast when the new list is longer,
 *  episodeInfo always refreshed. */
export function mergeDetails(meta, d) {
  const out = { ...meta };
  if (d.released && !meta.released) out.released = d.released;
  for (const k of ["director", "cast"]) if (d[k]?.length > (meta[k]?.length ?? 0)) out[k] = d[k];
  if (d.episodeInfo) out.episodeInfo = d.episodeInfo;
  return out;
}

// --- CLI ------------------------------------------------------------------------
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const argv = process.argv.slice(2);
  const opt = (name, def) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : def;
  };
  const [cmd] = argv;
  if (cmd === "get") {
    const id = argv.find((a) => /^tt\d+$/.test(a));
    if (!id) {
      console.error("usage: get <tt id> [--tv]");
      process.exit(1);
    }
    console.log(JSON.stringify(await fetchDetails(id, argv.includes("--tv") ? "tv" : "movie"), null, 2));
  } else if (cmd === "backfill") {
    const OLD = opt("old", "C:\\Users\\PC\\Documents\\subtitle\\old");
    const SITE = (opt("site", "http://localhost:3000") ?? "").replace(/\/$/, "");
    const ONLY = opt("only");
    const DRY = argv.includes("--dry-run");
    const FORCE = argv.includes("--force");
    let KEY = process.env.ADMIN_API_KEY;
    const envFile = new URL("../.env.local", import.meta.url);
    if (!KEY && existsSync(envFile)) KEY = readFileSync(envFile, "utf8").match(/^ADMIN_API_KEY=(.+)$/m)?.[1]?.trim();
    if (!KEY && !DRY) {
      console.error("ADMIN_API_KEY not found (.env.local or environment).");
      process.exit(1);
    }
    let updated = 0, same = 0, skipped = 0, failed = 0;
    for (const name of readdirSync(OLD)) {
      if (ONLY && name.toLowerCase() !== ONLY.toLowerCase()) continue;
      const file = join(OLD, name, "film.json");
      if (!existsSync(file)) continue;
      const meta = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
      if (!meta.slug || (!meta.imdbId && !FORCE)) {
        skipped++;
        console.log(`  - ${name}: ${meta.imdbId ? "no slug" : "no imdbId"}`);
        continue;
      }
      const next = meta.imdbId ? mergeDetails(meta, await fetchDetails(meta.imdbId, meta.type)) : meta;
      if (!FORCE && JSON.stringify(next) === JSON.stringify(meta)) {
        same++;
        continue;
      }
      const eps = next.episodeInfo ? Object.keys(next.episodeInfo).length : 0;
      const what = `director ${next.director?.length ?? 0}, cast ${next.cast?.length ?? 0}, released ${next.released ?? "-"}${next.type === "tv" ? `, episodes ${eps}` : ""}`;
      if (DRY) {
        updated++;
        console.log(`  ~ ${name}: ${what} (dry run)`);
        continue;
      }
      const { release, translator, ...fields } = next; // same fields sync-films sends
      const res = await fetch(`${SITE}/api/admin/titles`, {
        method: "POST",
        headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify(fields),
      });
      if (res.ok) {
        writeFileSync(file, JSON.stringify(next, null, 2) + "\n", "utf8");
        updated++;
        console.log(`  ✓ ${name}: ${what}`);
      } else {
        failed++;
        console.log(`  ✗ ${name}: ${res.status} ${(await res.text()).slice(0, 150)}`);
      }
    }
    console.log(`Done: ${updated} updated, ${same} already complete, ${skipped} skipped, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  } else {
    console.error("commands: get <tt id> [--tv] | backfill --site URL [--only FOLDER] [--dry-run]");
    process.exit(1);
  }
}
