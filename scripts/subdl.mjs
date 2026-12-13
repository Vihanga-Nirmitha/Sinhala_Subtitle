// SubDL.com API helper (English subtitles) - fallback when OpenSubtitles has no downloads left
// or doesn't have the title.
//
//   node scripts/subdl.mjs search --query "Leo" [--year 2023] [--type movie|tv]
//                                 [--season 1] [--episode 2] [--imdb tt15108574] [--limit 10]
//   node scripts/subdl.mjs download <url> <output-path> [--season 1 --episode 2]
//   node scripts/subdl.mjs download <url> <folder> --all   (season pack: every .srt into <folder>, one download)
//   node scripts/subdl.mjs quota
//
// <url> is the "url" from search (e.g. /subtitle/3197651-3213944.zip). SubDL delivers a .zip; the
// .srt inside is saved as <output-path>. For a season pack, --season/--episode picks the episode.
// Downloads have a daily limit per account (50 on a free key, reset at 00:00 UTC). Every download
// answer carries x-ratelimit-limit / -remaining / -reset; they are saved to scripts/.cache/subdl-quota.json.
// `quota` prints that saved state (no request is sent, so it costs nothing). Once remaining is 0,
// `download` refuses straight away until the reset time instead of asking SubDL again. Searches
// don't use download slots.
//
// Needs in .env.local (free account at https://subdl.com, API key in the account panel):
//   SUBDL_API_KEY

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname } from "node:path";
import { inflateRawSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const env = {};
const envFile = new URL("../.env.local", import.meta.url);
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const API_KEY = process.env.SUBDL_API_KEY || env.SUBDL_API_KEY || "";
const API = "https://api.subdl.com/api/v1/subtitles";
const DL = "https://dl.subdl.com";
const SUB_EXT = /\.(srt|vtt|ass|ssa|sub)$/i;
const MAX_FILE = 5 * 1024 * 1024; // a subtitle is never this big; guards against zip bombs
const QUOTA_FILE = new URL("./.cache/subdl-quota.json", import.meta.url);

/** Saved download quota, with remaining reset to the full limit once the reset time has passed. */
function readQuota() {
  let q = null;
  try { q = JSON.parse(readFileSync(QUOTA_FILE, "utf8")); } catch { return { known: false }; }
  if (!q || typeof q !== "object") return { known: false };
  const resetMs = Date.parse(q.reset ?? "");
  if (Number.isFinite(resetMs) && resetMs <= Date.now()) {
    return { known: true, limit: q.limit ?? null, remaining: q.limit ?? null, reset: null, checked: q.checked, note: "reset time has passed" };
  }
  return { known: true, ...q };
}

/** Remember the quota headers of a download answer. */
function saveQuota(res) {
  const h = (k) => res.headers.get(k);
  const limit = Number(h("x-ratelimit-limit"));
  const remaining = Number(h("x-ratelimit-remaining"));
  let reset = h("x-ratelimit-reset");
  const retry = Number(h("retry-after"));
  if (!reset && Number.isFinite(retry) && retry > 0) reset = new Date(Date.now() + retry * 1000).toISOString();
  if (!Number.isFinite(limit) && !Number.isFinite(remaining) && !reset) return null;
  // A successful download sometimes carries "limit: 0, remaining: 0" and no reset time, while the
  // account still has downloads left (2026-12-06: 49 left on the SubDL site). Don't save that, or the
  // quota would read 0 forever; only a 429 or a real limit counts.
  if (res.ok && limit === 0) return null;
  const q = {
    limit: Number.isFinite(limit) ? limit : null,
    remaining: Number.isFinite(remaining) ? remaining : (res.status === 429 ? 0 : null),
    reset: reset ?? null,
    checked: new Date().toISOString(),
  };
  try {
    mkdirSync(dirname(fileURLToPath(QUOTA_FILE)), { recursive: true });
    writeFileSync(QUOTA_FILE, JSON.stringify(q, null, 2));
  } catch { /* quota file is only a convenience */ }
  return q;
}

const untilText = (iso) => {
  const ms = Date.parse(iso ?? "") - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const m = Math.round(ms / 60000);
  return `${Math.floor(m / 60)} h ${m % 60} min`;
};

const fail = (msg, extra) => {
  console.error(JSON.stringify({ ok: false, error: msg, ...extra }));
  process.exit(1);
};

function args(list) {
  const o = { _: [] };
  for (let i = 0; i < list.length; i++) {
    if (list[i].startsWith("--")) o[list[i].slice(2)] = list[i + 1] == null || list[i + 1].startsWith("--") ? true : list[++i];
    else o._.push(list[i]);
  }
  return o;
}

const epTag = (s) => {
  const m = String(s ?? "").match(/s(\d{1,2})[ ._-]?e(\d{1,3})/i) ?? String(s ?? "").match(/(\d{1,2})x(\d{2,3})/i);
  return m ? { season: Number(m[1]), episode: Number(m[2]) } : null;
};

/** Minimal ZIP reader (stored + deflate), enough for SubDL archives. Returns [{name, data}]. */
function unzip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return null;
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = [];
  for (let n = 0; n < count && p + 46 <= buf.length; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), elen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nlen).toString("utf8");
    p += 46 + nlen + elen + clen;
    if (name.endsWith("/") || !SUB_EXT.test(name) || usize > MAX_FILE) continue;
    if (buf.readUInt32LE(local) !== 0x04034b50) continue;
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + csize);
    let data;
    if (method === 0) data = raw;
    else if (method === 8) {
      try { data = inflateRawSync(raw, { maxOutputLength: MAX_FILE }); } catch { continue; }
    } else continue;
    out.push({ name: basename(name.replace(/\\/g, "/")), data });
  }
  return out;
}

const [cmd, ...rest] = process.argv.slice(2);

if (cmd === "search") {
  if (!API_KEY) fail("SUBDL_API_KEY is not set in .env.local (free account at https://subdl.com, key in the account panel)");
  const o = args(rest);
  if (!o.query && !o.imdb) fail("search needs --query or --imdb");
  const p = new URLSearchParams({ api_key: API_KEY, languages: "EN", subs_per_page: "30", releases: "1", comment: "1" });
  if (o.imdb) p.set("imdb_id", o.imdb.startsWith("tt") ? o.imdb : `tt${o.imdb}`);
  else p.set("film_name", o.query);
  const type = o.type === "episode" ? "tv" : o.type;
  if (type) p.set("type", type);
  if (o.year) p.set("year", o.year);
  if (o.season) p.set("season_number", o.season);
  if (o.episode) p.set("episode_number", o.episode);
  let res;
  try {
    res = await fetch(`${API}?${p}`, { headers: { Accept: "application/json" } });
  } catch (e) {
    fail(`SubDL search request failed: ${e.message}`);
  }
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { fail(`SubDL search -> ${res.status}, not JSON`, { response: text.slice(0, 200) }); }
  if (!data.status) {
    const msg = String(data.error ?? data.message ?? "");
    if (/can'?t find|not found|no subtitle/i.test(msg)) {
      console.log(JSON.stringify({ ok: true, total: 0, results: [] }, null, 2));
      process.exit(0);
    }
    fail(`SubDL search -> ${res.status} ${msg}`);
  }
  const film = data.results?.[0] ?? {};
  const want = { season: o.season ? Number(o.season) : null, episode: o.episode ? Number(o.episode) : null };
  const results = (data.subtitles ?? [])
    .filter((s) => /^(en|english)$/i.test(String(s.lang ?? s.language ?? "en")))
    .map((s) => {
      const tag = epTag(s.release_name ?? s.name);
      return {
        url: String(s.url ?? "").split("?")[0], // SubDL appends api_key - keep it out of logs
        file_name: s.release_name || s.name,
        releases: s.releases,
        season: s.season ?? tag?.season ?? null,
        episode: s.episode ?? tag?.episode ?? null,
        full_season: Boolean(s.full_season),
        episode_from: s.episode_from ?? null,
        episode_end: s.episode_end ?? null,
        hearing_impaired: Boolean(s.hi) || /\b(sdh|hi)\b/i.test(s.release_name ?? s.name ?? ""),
        author: s.author,
        comment: s.comment,
        title: film.name,
        year: film.year ?? (film.first_air_date ? Number(String(film.first_air_date).slice(0, 4)) : undefined),
        type: film.type,
        imdb_id: film.imdb_id,
      };
    })
    // For an episode search keep that episode, or season packs that contain it.
    .filter((r) => {
      if (want.episode == null) return true;
      if (r.season != null && want.season != null && r.season !== want.season) return false;
      if (r.episode === want.episode) return true;
      if (r.full_season) return true;
      return r.episode_from != null && r.episode_end != null && want.episode >= r.episode_from && want.episode <= r.episode_end;
    })
    .slice(0, Number(o.limit ?? 10));
  console.log(JSON.stringify({ ok: true, total: results.length, results }, null, 2));
} else if (cmd === "download") {
  const o = args(rest);
  const [url, outArg] = o._;
  if (!url || !outArg) fail("usage: download <url> <output-path> [--season N --episode M]");
  // Accept "/subtitle/123-456.zip", "123-456.zip" or the full link. Git Bash rewrites arguments
  // that start with "/" into Windows paths, so only the file id at the end is trusted.
  if (/^https?:\/\//.test(url) && !url.startsWith(`${DL}/`)) fail("Only dl.subdl.com links are accepted");
  const id = String(url).replace(/\\/g, "/").split("?")[0].match(/([\w-]+\.zip)$/)?.[1];
  if (!id) fail(`Not a SubDL download link: ${url}`);
  const saved = readQuota();
  if (saved.known && saved.remaining === 0 && saved.reset) {
    fail("SubDL daily download limit reached; not asking again until the reset. Don't retry: use other sources or wait.", {
      quota_exhausted: true, limit: saved.limit, remaining: 0, reset: saved.reset, reset_in: untilText(saved.reset),
    });
  }
  const link = `${DL}/subtitle/${id}${API_KEY ? `?api_key=${encodeURIComponent(API_KEY)}` : ""}`;
  const res = await fetch(link);
  const q = saveQuota(res);
  if (res.status === 429) {
    fail("SubDL daily download limit reached (HTTP 429). Don't retry: it stays refused until the reset.", {
      quota_exhausted: true, limit: q?.limit ?? null, remaining: 0, reset: q?.reset ?? null, reset_in: untilText(q?.reset),
    });
  }
  if (!res.ok) fail(`File download failed: ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const head = buf.subarray(0, 512).toString("utf8").trimStart().toLowerCase();
  if (/^<(!doctype|html|meta|head|iframe|body)/.test(head)) {
    fail("Downloaded an HTML page instead of a subtitle (probably blocked by the network/ISP). Nothing saved.");
  }
  let files = buf.readUInt32LE(0) === 0x04034b50 ? unzip(buf) : [{ name: basename(outArg), data: buf }];
  if (!files) fail("Could not read the downloaded archive (not a zip?)");
  files = files.filter((f) => /\.srt$/i.test(f.name));
  if (!files.length) fail("No .srt file inside the download");
  if (o.all) {
    // --all: save every .srt of the archive (a season pack) into <output-path> as a folder: one
    // download for the whole season. File names come from the archive, so only the base name is
    // kept and anything outside [\w .()-] is replaced.
    mkdirSync(outArg, { recursive: true });
    const saved = [];
    for (const f of files) {
      if (f.data.length > MAX_FILE) continue;
      const name = basename(String(f.name).replace(/\\/g, "/")).replace(/[^\w .()-]/g, "_").replace(/^\.+/, "");
      if (!name || !/\.srt$/i.test(name)) continue;
      writeFileSync(`${outArg}/${name}`, f.data);
      saved.push(name);
    }
    console.log(JSON.stringify({ ok: true, saved_dir: outArg, files: saved, subdl_remaining: q?.remaining ?? null }));
    process.exit(0);
  }
  let pick = files[0];
  if (files.length > 1) {
    if (!o.episode) fail("The archive has several .srt files - pass --season/--episode", { files: files.map((f) => f.name) });
    const s = o.season ? Number(o.season) : null, e = Number(o.episode);
    // Archive names sometimes carry only "E02" (no season): accept that too.
    // NFKC turns styled Unicode names ("𝐒𝟎𝟏𝐄𝟎𝟑") into plain "S01E03".
    const tagOf = (raw) => {
      const n = String(raw).normalize("NFKC");
      const m = n.match(/(?:^|[ ._-])e(\d{1,3})(?=[ ._-]|$)/i);
      return epTag(n) ?? (m ? { season: null, episode: Number(m[1]) } : null);
    };
    const matches = files.filter((f) => { const t = tagOf(f.name); return t && t.episode === e && (s == null || t.season == null || t.season === s); });
    // Prefer the non-hearing-impaired file when the archive has both.
    pick = matches.find((f) => !/(^|[^a-z])(hi|sdh)([^a-z]|$)/i.test(f.name)) ?? matches[0];
    if (!pick) fail(`No file for episode ${o.season ? `S${o.season}` : ""}E${o.episode} in the archive`, { files: files.map((f) => f.name) });
  }
  const out = SUB_EXT.test(outArg) ? outArg : `${outArg}.srt`;
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, pick.data);
  console.log(JSON.stringify({ ok: true, saved: out, file_name: pick.name, archive_files: files.length, subdl_remaining: q?.remaining ?? null }));
} else if (cmd === "quota") {
  const q = readQuota();
  if (!q.known) {
    console.log(JSON.stringify({ ok: true, known: false, note: "no SubDL download yet on this PC; the limit shows after the first download (free key: 50 a day, reset 00:00 UTC)" }, null, 2));
  } else {
    console.log(JSON.stringify({ ok: true, ...q, reset_in: untilText(q.reset) }, null, 2));
  }
} else {
  fail("commands: search | download | quota");
}
