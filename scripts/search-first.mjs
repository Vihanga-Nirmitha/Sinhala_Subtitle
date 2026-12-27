// "Search first" list: titles people searched for on the site that found nothing.
// The site logs those searches in Firestore (missedSearches); this script turns them into
// C:\Users\PC\Documents\subtitle\searchfirst.txt, which the scan handles before anything else.
// No Claude needed: titles are identified with IMDb's public title suggestions, and subtitle
// availability with OpenSubtitles searches (searches don't use the download quota).
//
//   node scripts/search-first.mjs export [--site URL] [--check N]
//        resolve new searches to IMDb titles, drop junk / titles already on the site / searches
//        older than 60 days, write searchfirst.txt; --check N: check OpenSubtitles for the top N (default 30)
//        (a title that is downloaded but not uploaded yet stays on the list, marked as such)
//   node scripts/search-first.mjs done <tt id> [...]      uploaded to the site: remove from Firestore and
//        searchfirst.txt (sync-films.mjs runs this by itself after every successful upload)
//   node scripts/search-first.mjs theatre <tt id> [...]   only a theatre-copy subtitle so far: keep, mark it
//   node scripts/search-first.mjs wrong <tt id> [...]     matched to the wrong title: mark those searches junk
//        (so the next export doesn't bring them back) and remove them from the list
//   node scripts/search-first.mjs resolve "<search text>" [...]   test the title lookup

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const DOCS = "C:\\Users\\PC\\Documents\\subtitle";
const OUT = join(DOCS, "searchfirst.txt");
const EXPIRE_DAYS = 60;
const REPO = fileURLToPath(new URL("..", import.meta.url));

const argv = process.argv.slice(2);
const opt = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : def;
};
const SITE = (opt("site", "https://www.sinhalasubtitle.com") ?? "").replace(/\/$/, "");

let KEY = process.env.ADMIN_API_KEY;
const envFile = new URL("../.env.local", import.meta.url);
if (!KEY && existsSync(envFile)) KEY = readFileSync(envFile, "utf8").match(/^ADMIN_API_KEY=(.+)$/m)?.[1]?.trim();
if (!KEY) {
  console.error("ADMIN_API_KEY not found (.env.local or environment).");
  process.exit(1);
}

async function api(method, body) {
  const res = await fetch(`${SITE}/api/admin/missed-searches`, {
    method,
    headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} missed-searches: ${res.status} ${data.error ?? ""}`);
  return data;
}

// ---- identifying titles ---------------------------------------------------------------------

const norm = (s) =>
  String(s ?? "")
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");

// Words people add to a search that aren't part of the title.
const NOISE = new Set(
  ("sinhala sinhalen subtitle subtitles sub subs film films movie movies tv series season episode ep " +
    "full hd download new latest english hindi tamil telugu malayalam kannada korean japanese chinese spanish " +
    "kdrama drama anime part").split(" "),
);

function cleanQuery(text) {
  const words = norm(text).split(" ");
  const year = words.find((w) => /^(19|20)\d\d$/.test(w));
  const kept = words.filter((w) => !NOISE.has(w) && w !== year && !/^s\d+(e\d+)?$/.test(w));
  return { query: kept.join(" "), year: year ? Number(year) : undefined };
}

const TYPES = { movie: "movie", tvMovie: "movie", tvSeries: "tv", tvMiniSeries: "tv" };

function similar(a, b) {
  if (!a || !b) return false;
  if (a === b || a.includes(b) || b.includes(a)) return true;
  const A = new Set(a.split(" ")), B = new Set(b.split(" "));
  const common = [...A].filter((w) => B.has(w)).length;
  return common / Math.max(A.size, B.size) >= 0.5;
}

/** IMDb's public title suggestions (the search box's data). Returns null when nothing fits. */
async function resolve(text) {
  const { query, year } = cleanQuery(text);
  if (query.length < 3) return null;
  const res = await fetch(`https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(query)}.json`);
  if (!res.ok) throw new Error(`IMDb suggestion ${res.status}`);
  const hits = ((await res.json()).d ?? []).filter((d) => /^tt\d+$/.test(d.id) && TYPES[d.qid] && similar(norm(d.l), query));
  // Same name, several titles ("Leo"): the most popular one on IMDb (lowest rank) unless a year was given.
  const exact = hits.filter((d) => norm(d.l) === query).sort((a, b) => (a.rank ?? 1e12) - (b.rank ?? 1e12));
  const pick = (year && hits.find((d) => d.y === year)) || exact[0] || hits[0];
  return pick ? { imdbId: pick.id, title: pick.l, year: pick.y ?? null, type: TYPES[pick.qid] } : null;
}

// ---- titles we already have -----------------------------------------------------------------

const SUB_FILE = /\.(srt|vtt|ass|ssa|sub)$/i;

/** finished: uploaded (old\) or taken down, the request can go. waiting: subtitle downloaded, not uploaded yet. */
function localImdbIds() {
  const ids = new Set();
  const waiting = new Set();
  for (const area of ["old", "takedowns", "new", "english", "english-done"]) {
    const finished = area === "old" || area === "takedowns";
    const dir = join(DOCS, area);
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir, { withFileTypes: true })) {
      if (!f.isDirectory()) continue;
      try {
        const meta = JSON.parse(readFileSync(join(dir, f.name, "film.json"), "utf8"));
        if (!meta.imdbId) continue;
        if (finished) ids.add(meta.imdbId);
        else if (readdirSync(join(dir, f.name), { recursive: true }).some((n) => SUB_FILE.test(n))) waiting.add(meta.imdbId);
      } catch {}
    }
  }
  // Titles taken down after a copyright notice (scripts/takedown.mjs): never suggest them again.
  const td = join(DOCS, "takedowns");
  if (existsSync(td)) {
    for (const f of readdirSync(td)) {
      if (!f.endsWith(".takedown.json")) continue;
      try {
        const meta = JSON.parse(readFileSync(join(td, f), "utf8"));
        if (meta.imdbId) ids.add(meta.imdbId);
      } catch {}
    }
  }
  return { finished: ids, waiting };
}

// ---- subtitle availability (OpenSubtitles search, no download quota) -------------------------

const THEATRE = /\b(cam|camrip|hdcam|ts|hdts|telesync|tc|hdtc|telecine|pre ?dvd|predvdrip|hq ?cam)\b/i;
const ORIGINAL = /\b(web|web ?dl|webrip|web ?rip|bluray|blu ?ray|bdrip|brrip|bd|amzn|nf|dsnp|hmax|atvp|hulu|itunes|dvdrip|hdtv)\b/i;

function availability(entry) {
  try {
    const out = execFileSync(
      "node",
      ["scripts/opensubtitles.mjs", "search", "--imdb", entry.imdbId, "--type", entry.type === "tv" ? "episode" : "movie", "--limit", "50"],
      { cwd: REPO, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 60000 },
    );
    const results = (JSON.parse(out).results ?? []).filter((r) => !r.machine_translated && !r.ai_translated);
    if (!results.length) return "none yet";
    const names = results.map((r) => (r.release || r.file_name || "").replace(/[._-]+/g, " "));
    const original = names.filter((n) => ORIGINAL.test(n) && !THEATRE.test(n)).length;
    const theatre = names.filter((n) => THEATRE.test(n)).length;
    if (original) return `ORIGINAL available (${original} files)`;
    if (theatre) return `theatre copy only (${theatre} files)`;
    return `available (${results.length} files, release type unclear)`;
  } catch {
    return "not checked (OpenSubtitles error)";
  }
}

// ---- searchfirst.txt ----------------------------------------------------------------------------

const day = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10) : "-");

function writeList(entries) {
  const lines = [
    "# Search first: titles people searched for on the site that found nothing.",
    `# Written by scripts/search-first.mjs on ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC. Most searched first.`,
    "# The scan handles these before anything else. A title is removed here and in Firestore once it is uploaded (sync-films does it).",
    "# Only a theatre-copy subtitle so far -> node scripts/search-first.mjs theatre <imdb> (stays on the list until the original exists).",
    "#",
    "# rank | searches | title (year) | type | imdb | first searched | last searched | status | subtitles on OpenSubtitles | searched as",
  ];
  entries.forEach((e, i) => {
    lines.push(
      [
        i + 1,
        e.count,
        `${e.title}${e.year ? ` (${e.year})` : ""}`,
        e.type,
        e.imdbId,
        day(e.firstAt),
        day(e.lastAt),
        e.downloaded ? "downloaded, waiting for upload" : e.status === "theatre" ? "have theatre copy, need original" : "waiting",
        e.subs ?? "not checked",
        e.texts.slice(0, 3).map((t) => `"${t}"`).join(", "),
      ].join(" | "),
    );
  });
  writeFileSync(OUT, lines.join("\r\n") + "\r\n", "utf8");
}

const [cmd, ...rest] = argv;

if (cmd === "resolve") {
  // Test the title lookup: node scripts/search-first.mjs resolve "leo tamil movie" "squid game s2"
  for (const text of rest) console.log(JSON.stringify({ text, ...cleanQuery(text), match: await resolve(text) }));
} else if (cmd === "export") {
  const checkTop = Number(opt("check", 30));
  const { items } = await api("GET");
  const now = Date.now();
  const { finished, waiting } = localImdbIds();
  const remove = [];
  const updates = [];
  let resolved = 0, junk = 0;

  for (const it of items) {
    if (now - (it.lastAt ?? 0) > EXPIRE_DAYS * 86400000) { remove.push(it.id); continue; }
    if (it.status === "junk") continue;
    if (!it.imdbId) {
      try {
        const r = await resolve(it.text);
        if (r) { Object.assign(it, r); updates.push({ id: it.id, ...r }); resolved++; }
        else { it.status = "junk"; updates.push({ id: it.id, status: "junk" }); junk++; }
      } catch (err) {
        console.error(`could not look up "${it.text}": ${err.message}`); // try again next run
      }
    }
    if (it.imdbId && finished.has(it.imdbId)) remove.push(it.id); // already on the site (or taken down)
  }
  for (let i = 0; i < updates.length; i += 500) await api("PATCH", { updates: updates.slice(i, i + 500) });
  for (let i = 0; i < remove.length; i += 500) await api("DELETE", { ids: remove.slice(i, i + 500) });

  // One line per title: different spellings of the same title are added together.
  const removed = new Set(remove);
  const byTitle = new Map();
  for (const it of items) {
    if (removed.has(it.id) || it.status === "junk" || !it.imdbId) continue;
    const e = byTitle.get(it.imdbId) ?? { ...it, count: 0, firstAt: Infinity, lastAt: 0, texts: [] };
    e.count += it.count ?? 1;
    e.firstAt = Math.min(e.firstAt, it.firstAt ?? now);
    e.lastAt = Math.max(e.lastAt, it.lastAt ?? 0);
    if (it.status === "theatre") e.status = "theatre";
    e.texts.push(it.text);
    byTitle.set(it.imdbId, e);
  }
  const entries = [...byTitle.values()].sort((a, b) => b.count - a.count || b.lastAt - a.lastAt);
  for (const e of entries) e.downloaded = waiting.has(e.imdbId);
  entries.filter((e) => !e.downloaded).slice(0, checkTop).forEach((e) => (e.subs = availability(e)));
  writeList(entries);
  console.log(JSON.stringify({ ok: true, file: OUT, titles: entries.length, newlyResolved: resolved, junk, removed: remove.length }));
} else if (cmd === "done" || cmd === "theatre" || cmd === "wrong") {
  const ids = rest.filter((a) => /^tt\d+$/.test(a));
  if (!ids.length) {
    console.error(`usage: ${cmd} <tt id> [...]`);
    process.exit(1);
  }
  const { items } = await api("GET");
  const docs = items.filter((it) => ids.includes(it.imdbId)).map((it) => it.id);
  if (docs.length) {
    if (cmd === "done") await api("DELETE", { ids: docs });
    else await api("PATCH", { updates: docs.map((id) => ({ id, status: cmd === "wrong" ? "junk" : "theatre" })) });
  }
  // Keep searchfirst.txt in step without a full export.
  if (existsSync(OUT)) {
    const lines = readFileSync(OUT, "utf8").split(/\r?\n/).filter(Boolean);
    const next = lines
      .filter((l) => cmd === "theatre" || l.startsWith("#") || !ids.includes(l.split(" | ")[4]))
      .map((l) => {
        const p = l.split(" | ");
        if (cmd === "theatre" && !l.startsWith("#") && ids.includes(p[4])) p[7] = "have theatre copy, need original";
        return p.join(" | ");
      });
    writeFileSync(OUT, next.join("\r\n") + "\r\n", "utf8");
  }
  console.log(JSON.stringify({ ok: true, [cmd]: ids, documents: docs.length }));
} else {
  console.error("commands: export [--site URL] [--check N] | done <tt id...> | theatre <tt id...> | wrong <tt id...>");
  process.exit(1);
}
