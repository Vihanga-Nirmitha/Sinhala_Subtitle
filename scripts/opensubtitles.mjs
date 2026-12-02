// OpenSubtitles.com REST API helper (English subtitles).
//
//   node scripts/opensubtitles.mjs search --query "Leo" [--year 2023] [--type movie|episode]
//                                         [--season 1] [--episode 2] [--imdb tt15108574] [--limit 10]
//   node scripts/opensubtitles.mjs download <file_id> <output-path>
//   node scripts/opensubtitles.mjs quota
//
// Needs in .env.local (free account + API consumer at https://www.opensubtitles.com/en/consumers):
//   OPENSUBTITLES_API_KEY, OPENSUBTITLES_USERNAME, OPENSUBTITLES_PASSWORD
//   OPENSUBTITLES_APP_NAME (optional, the consumer name you registered; default "SinhalaSubs")

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const env = {};
const envFile = new URL("../.env.local", import.meta.url);
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const get = (k) => process.env[k] || env[k] || "";
const API_KEY = get("OPENSUBTITLES_API_KEY");
const USER_AGENT = `${get("OPENSUBTITLES_APP_NAME") || "SinhalaSubs"} v1.0`;
const TOKEN_FILE = new URL("../node_modules/.cache/opensubtitles-token.json", import.meta.url);
let BASE = "https://api.opensubtitles.com/api/v1";

const fail = (msg, extra) => {
  console.error(JSON.stringify({ ok: false, error: msg, ...extra }));
  process.exit(1);
};
if (!API_KEY) fail("OPENSUBTITLES_API_KEY is not set in .env.local");

async function call(path, { method = "GET", body, token, retried = false } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Api-Key": API_KEY,
      "User-Agent": USER_AGENT,
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text.slice(0, 300) };
  }
  // A cached token can be revoked server-side before it expires: log in again once and retry.
  if (res.status === 401 && token && !retried) {
    const fresh = await login();
    return call(path, { method, body, token: fresh, retried: true });
  }
  if (!res.ok) fail(`OpenSubtitles ${method} ${path} -> ${res.status}`, { response: data });
  return data;
}

/** Logs in once and caches the token (valid ~24h) so we don't hit the login rate limit. */
async function token() {
  if (existsSync(TOKEN_FILE)) {
    const t = JSON.parse(readFileSync(TOKEN_FILE, "utf8"));
    if (t.token && Date.now() - t.at < 20 * 3600 * 1000) {
      if (t.base) BASE = t.base;
      return t.token;
    }
  }
  return login();
}

async function login() {
  BASE = "https://api.opensubtitles.com/api/v1";
  const username = get("OPENSUBTITLES_USERNAME");
  const password = get("OPENSUBTITLES_PASSWORD");
  if (!username || !password) fail("OPENSUBTITLES_USERNAME / OPENSUBTITLES_PASSWORD are not set in .env.local");
  const data = await call("/login", { method: "POST", body: { username, password } });
  if (data.base_url) BASE = `https://${data.base_url.replace(/^https?:\/\//, "")}/api/v1`;
  mkdirSync(dirname(fileURLToPath(TOKEN_FILE)), { recursive: true });
  writeFileSync(TOKEN_FILE, JSON.stringify({ token: data.token, base: BASE, at: Date.now() }));
  return data.token;
}

function args(list) {
  const o = {};
  for (let i = 0; i < list.length; i++) if (list[i].startsWith("--")) o[list[i].slice(2)] = list[++i];
  return o;
}

const [cmd, ...rest] = process.argv.slice(2);

if (cmd === "search") {
  const o = args(rest);
  if (!o.query && !o.imdb) fail("search needs --query or --imdb");
  // The API wants lower-case values and alphabetically sorted parameters.
  const p = { languages: "en", order_by: "download_count", order_direction: "desc" };
  if (o.query) p.query = o.query.toLowerCase();
  if (o.year) p.year = o.year;
  if (o.type) p.type = o.type;
  if (o.season) p.season_number = o.season;
  if (o.episode) p.episode_number = o.episode;
  if (o.imdb) p[o.type === "episode" ? "parent_imdb_id" : "imdb_id"] = String(o.imdb).replace(/^tt0*/, "");
  const qs = Object.keys(p).sort().map((k) => `${k}=${encodeURIComponent(p[k])}`).join("&");
  const data = await call(`/subtitles?${qs}`);
  const limit = Number(o.limit ?? 10);
  const results = (data.data ?? []).slice(0, limit).map((d) => {
    const a = d.attributes ?? {};
    const f = a.feature_details ?? {};
    return {
      file_id: a.files?.[0]?.file_id,
      file_name: a.files?.[0]?.file_name,
      release: a.release,
      downloads: a.download_count,
      hearing_impaired: a.hearing_impaired,
      machine_translated: a.machine_translated,
      ai_translated: a.ai_translated,
      fps: a.fps,
      title: f.parent_title || f.title,
      year: f.year,
      type: f.feature_type,
      season: f.season_number,
      episode: f.episode_number,
      imdb_id: f.imdb_id ? `tt${String(f.imdb_id).padStart(7, "0")}` : undefined,
      parent_imdb_id: f.parent_imdb_id ? `tt${String(f.parent_imdb_id).padStart(7, "0")}` : undefined,
    };
  });
  console.log(JSON.stringify({ ok: true, total: data.total_count, results }, null, 2));
} else if (cmd === "download") {
  const [fileId, outArg] = rest;
  if (!fileId || !outArg) fail("usage: download <file_id> <output-path>");
  // API file names often have no extension ("Movie.2023.720p.WEBRip"); files are delivered as SRT.
  const out = /\.(srt|vtt|ass|ssa|sub)$/i.test(outArg) ? outArg : `${outArg}.srt`;
  const t = await token();
  const data = await call("/download", { method: "POST", body: { file_id: Number(fileId) }, token: t });
  if (!data.link) fail("No download link returned", { response: data });
  const res = await fetch(data.link);
  if (!res.ok) fail(`File download failed: ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  // Some ISPs (e.g. "court order" block pages) return an HTML page instead of the file.
  const head = buf.subarray(0, 512).toString("utf8").trimStart().toLowerCase();
  if ((res.headers.get("content-type") ?? "").includes("text/html") || /^<(!doctype|html|meta|head|iframe|body)/.test(head)) {
    fail("Downloaded an HTML page instead of a subtitle (probably blocked by the network/ISP). Nothing saved; try again later or on another network.", {
      remaining: data.remaining,
    });
  }
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, buf);
  console.log(JSON.stringify({ ok: true, saved: out, file_name: data.file_name, remaining: data.remaining, reset_time: data.reset_time }));
} else if (cmd === "quota") {
  const t = await token();
  const data = await call("/infos/user", { token: t });
  console.log(JSON.stringify({ ok: true, ...data.data }, null, 2));
} else {
  fail("commands: search | download | quota");
}
