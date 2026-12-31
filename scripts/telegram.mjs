// Posts new and trending titles to the Telegram channel, and makes a page to copy the same posts into WhatsApp.
//
//   node scripts/telegram.mjs                    preview only: nothing is sent
//   node scripts/telegram.mjs --send [--max 1]   posts to the channel (--max: at most this many now)
//   Other options: [--days 1] [--old DIR] [--site URL]
//
// - At most 5 posts a day, however often it runs, and every title only once ever (.cache/telegram/posted.json).
// - Latest: titles uploaded in the last --days days (from old\, where sync-films puts them).
// - Trending: this and last year's titles in the "most popular" row of the site's home page.
// - 18+ titles are left out. Posts link to the title's page, never to a file.
//
// sync-films.mjs runs this with --send after every upload to the live site.
//
// WhatsApp Channels have no official way to post from a program, so whatsapp.html has the day's posts
// with "copy" buttons, to paste by hand.
//
// --send needs in .env.local: TELEGRAM_BOT_TOKEN (from @BotFather; the bot must be an admin of the channel
// that can post) and TELEGRAM_CHANNEL (the @username from the channel's t.me/ link, or its -100... id).

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import sharp from "sharp";

const argv = process.argv.slice(2);
const opt = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : def;
};
const SEND = argv.includes("--send");
const DAYS = Number(opt("days", 1));
const MAX = Number(opt("max", 5));
const OLD = opt("old", "C:\\Users\\PC\\Documents\\subtitle\\old");
const SITE = opt("site", "https://www.sinhalasubtitle.com").replace(/\/$/, "");
if (!(DAYS > 0) || !(Number.isInteger(MAX) && MAX > 0)) fail("--days must be above 0 and --max a whole number above 0");

const PER_DAY = 5;
const TRENDING_PER_DAY = 2; // the other places go to the latest titles
const PER_LANGUAGE = 2; // most latest titles of one language a day
const SUB_EXT = /\.(srt|vtt|ass|ssa|sub|txt)$/i;
const IMG_EXT = /\.(jpe?g|png|webp)$/i;
const OUT = fileURLToPath(new URL("./.cache/telegram/", import.meta.url));
const STATE = join(OUT, "posted.json");
const since = Date.now() - DAYS * 864e5;
const today = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, this PC's date
mkdirSync(OUT, { recursive: true });

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

// One run at a time: two uploads finishing together must not post twice. An old lock is from a crashed run.
if (SEND) {
  const lock = join(OUT, "send.lock");
  if (existsSync(lock) && Date.now() - statSync(lock).mtimeMs > 10 * 60_000) rmSync(lock, { force: true });
  try {
    writeFileSync(lock, String(process.pid), { flag: "wx" });
  } catch {
    fail("another run is posting right now");
  }
  process.on("exit", () => rmSync(lock, { force: true }));
}

/** posted: slug -> { day, trending }. */
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : { posted: {} };
const saveState = () => writeFileSync(STATE, JSON.stringify(state, null, 1));

// --- trending: the home page's "most popular" row ---------------------------------
const trendingSlugs = [];
try {
  const res = await fetch(SITE, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`answered ${res.status}`);
  const row = (await res.text()).split(/<h2/).find((part) => part.includes("ජනප්\u200dරියම")) ?? "";
  for (const m of row.matchAll(/href="\/subtitle\/([a-z0-9-]+)"/g)) if (!trendingSlugs.includes(m[1])) trendingSlugs.push(m[1]);
  if (!trendingSlugs.length) console.warn("! no popular titles found on the home page: latest titles only");
} catch (e) {
  console.warn(`! ${SITE} could not be read (${e.message}): latest titles only`);
}

// --- titles from old\ -------------------------------------------------------------
const titles = [];
let adult = 0;
for (const folder of readdirSync(OLD, { withFileTypes: true })) {
  if (!folder.isDirectory()) continue;
  const dir = join(OLD, folder.name);
  const subsDir = join(dir, "subs");
  if (!existsSync(join(dir, "film.json")) || !existsSync(subsDir)) continue;
  // Creation times: when sync-films put the folder / file there, after the upload.
  const isNew = statSync(dir).birthtimeMs >= since;
  const newSubs = readdirSync(subsDir).filter((f) => SUB_EXT.test(f) && statSync(join(subsDir, f)).birthtimeMs >= since);
  // Folder names don't show the slug: older folders are read too, to find the trending titles.

  let t;
  try {
    t = JSON.parse(readFileSync(join(dir, "film.json"), "utf8").replace(/^\uFEFF/, ""));
  } catch (e) {
    console.warn(`! ${folder.name}: film.json could not be read (${e.message})`);
    continue;
  }
  if (!t.title || !t.slug) continue;
  const latest = isNew || newSubs.length > 0;
  const trending = trendingSlugs.includes(t.slug);
  if (!latest && !trending && state.posted[t.slug]?.day !== today) continue;
  if (t.adult) {
    adult++;
    continue;
  }
  const episodes = [...new Set(newSubs.map((f) => f.match(/s(\d{1,2})[ ._-]*e(\d{1,3})/i)).filter(Boolean)
    .map((m) => `s${m[1].padStart(2, "0")}e${m[2].padStart(2, "0")}`))].sort();
  const images = readdirSync(dir).filter((f) => IMG_EXT.test(f));
  const image = images.find((f) => /poster|banner|cover/i.test(f)) ?? images[0];
  titles.push({ ...t, latest, trending, episodes, image: image && join(dir, image) });
}

// Languages in the order visitors download most (the scan's order, 2026-12-08).
const LANGUAGE_ORDER = ["malayalam", "korean", "tamil", "hindi", "telugu", "english", "other", "chinese", "japanese", "kannada"];
const thisYear = new Date().getFullYear();
const score = (t) => {
  const lang = LANGUAGE_ORDER.indexOf(t.language);
  return Math.max(0, 10 - Math.max(0, thisYear - (t.year ?? 0)) * 3)
    + (lang < 0 ? 0 : (LANGUAGE_ORDER.length - lang) / 2)
    + (t.imdbRating ? (t.imdbRating - 6) * 1.5 : 0);
};
titles.sort((a, b) => score(b) - score(a));

const sentToday = titles.filter((t) => state.posted[t.slug]?.day === today);
const countToday = Object.values(state.posted).filter((p) => p.day === today).length;
const trendingToday = Object.values(state.posted).filter((p) => p.day === today && p.trending).length;
const room = Math.max(0, PER_DAY - countToday);
const free = titles.filter((t) => !state.posted[t.slug] && t.image && t.description);

const trendingPicks = trendingSlugs
  .map((slug) => free.find((t) => t.slug === slug))
  .filter((t) => t && (t.year ?? 0) >= thisYear - 1)
  .slice(0, Math.max(0, TRENDING_PER_DAY - trendingToday));
const latestPicks = [];
const perLanguage = {};
for (const t of sentToday) if (!state.posted[t.slug].trending) perLanguage[t.language] = (perLanguage[t.language] ?? 0) + 1;
for (const t of free) {
  if (!t.latest || trendingPicks.includes(t) || (perLanguage[t.language] ?? 0) >= PER_LANGUAGE) continue;
  perLanguage[t.language] = (perLanguage[t.language] ?? 0) + 1;
  latestPicks.push(t);
}
// Latest first, keeping places for the trending ones.
const planned = [
  ...latestPicks.slice(0, Math.max(0, room - trendingPicks.length)).map((t) => ({ ...t, why: "latest" })),
  ...trendingPicks.map((t) => ({ ...t, why: "trending" })),
].slice(0, room);

// --- text -------------------------------------------------------------------------
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const link = (t) => `${SITE}/subtitle/${t.slug}`;
const name = (t) => `${t.title}${t.year ? ` (${t.year})` : ""}`;
const kind = (t) =>
  `${t.language && t.language !== "other" ? t.language[0].toUpperCase() + t.language.slice(1) + " " : ""}${t.type === "tv" ? "TV Series" : "Movie"}`;

/** Whole sentences up to about `max` characters. */
function shorten(text, max = 260) {
  const s = text.replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > 60 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(" ")) + "…";
}

/** ["s01e01","s01e02","s01e04"] -> "S01E01-E02, S01E04" */
function episodeText(codes) {
  const runs = [];
  for (const c of codes) {
    const [, s, e] = c.match(/^s(\d+)e(\d+)$/);
    const last = runs.at(-1);
    if (last && last.s === s && Number(e) === Number(last.to) + 1) last.to = e;
    else runs.push({ s, from: e, to: e });
  }
  const parts = runs.map((r) => `S${r.s}E${r.from}${r.to !== r.from ? `-E${r.to}` : ""}`);
  return parts.length > 3 ? `${parts.slice(0, 3).join(", ")} +${parts.length - 3}` : parts.join(", ");
}

/** The same post for Telegram (HTML) and WhatsApp (plain text): b = bold, e = plain, a = link. */
const TG = { b: (s) => `<b>${esc(s)}</b>`, e: esc, a: (label, url) => `<a href="${esc(url)}">${esc(label)}</a>` };
const WA = { b: (s) => `*${s}*`, e: (s) => s, a: (label, url) => `${label}\n${url}` };

function postText(t, f) {
  const facts = [kind(t), t.imdbRating ? `⭐ ${t.imdbRating}` : null, (t.genres ?? []).slice(0, 3).join(", ")].filter(Boolean);
  const eps = t.type === "tv" ? episodeText(t.episodes) : "";
  return [
    t.why === "trending" || state.posted[t.slug]?.trending ? f.b("🔥 මේ දවස්වල ජනප්\u200dරියයි") : null,
    `${t.type === "tv" ? "📺" : "🎬"} ${f.b(name(t))}`,
    t.titleSi ? f.e(t.titleSi) : null,
    f.e(facts.join(" · ")),
    eps ? f.e(`🎞 ${eps}`) : null,
    "",
    f.e(shorten(t.description)),
    "",
    f.a("📥 සිංහල උපසිරැසි බාගන්න", link(t)),
  ].filter((l) => l !== null).join("\n");
}

// --- preview files ------------------------------------------------------------------
const jpegOf = (t) => sharp(readFileSync(t.image)).flatten({ background: "#fff" }).jpeg({ quality: 88 }).toBuffer();
const posts = [];
for (const t of planned) posts.push({ t, html: postText(t, TG), jpeg: await jpegOf(t) });

const page = (title, note, body) => `<!doctype html><html lang="si"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><style>
body{margin:0;background:#8fb3a0;font:15px/1.45 system-ui,"Segoe UI","Nirmala UI",sans-serif}
main{max-width:440px;margin:auto;padding:20px 12px}
.note{background:#fff8d6;color:#222;border-radius:10px;padding:10px 14px;margin-bottom:14px}
.msg{background:#fff;color:#111;border-radius:12px;overflow:hidden;margin-bottom:12px}
.msg img{display:block;width:100%;max-height:520px;object-fit:contain;background:#eee}
.text{padding:10px 14px;white-space:pre-wrap;overflow-wrap:anywhere}a{color:#1a73b8}
.bar{display:flex;gap:8px;padding:0 14px 14px}.bar button,.bar a{flex:1;font:inherit;font-weight:600;text-align:center;text-decoration:none;padding:10px;border:0;border-radius:8px;background:#147a4b;color:#fff;cursor:pointer}
.bar a{background:#e7e7e7;color:#111}
</style></head><body><main><div class="note">${note}</div>
${body || "Nothing to post."}</main></body></html>`;
const src = (jpeg) => `data:image/jpeg;base64,${jpeg.toString("base64")}`;

writeFileSync(join(OUT, "preview.html"), page(
  "Telegram preview",
  `${posts.length} post(s) planned, ${countToday} of ${PER_DAY} already sent today.`,
  posts.map((p) => `<div class="msg"><img alt="" src="${src(p.jpeg)}"><div class="text">${p.html}</div></div>`).join("\n"),
));

// WhatsApp: the whole day's posts (sent to Telegram today + planned), so both channels get the same ones.
const whatsapp = [];
for (const t of [...sentToday, ...planned]) {
  whatsapp.push(`<div class="msg"><img alt="" src="${src(await jpegOf(t))}"><div class="text">${esc(postText(t, WA))}</div>
<div class="bar"><a download="${esc(t.slug)}.jpg" href="${src(await jpegOf(t))}">1. Save poster</a><button type="button">2. Copy text</button></div></div>`);
}
writeFileSync(join(OUT, "whatsapp.html"), page(
  "WhatsApp posts",
  `${today}: ${whatsapp.length} post(s). For each: save the poster, copy the text, then add both in your WhatsApp Channel.`,
  whatsapp.join("\n") + `<script>
document.querySelectorAll(".bar button").forEach((b) => b.addEventListener("click", async () => {
  const text = b.closest(".msg").querySelector(".text").textContent;
  let ok = true;
  try { await navigator.clipboard.writeText(text); }
  catch { const a = document.createElement("textarea"); a.value = text; document.body.append(a); a.select(); ok = document.execCommand("copy"); a.remove(); }
  b.textContent = ok ? "Copied ✓" : "Copy failed: select the text";
}));
</script>`,
));

console.log(`Today ${today}: ${countToday} of ${PER_DAY} sent; ${planned.length} planned; ${adult} 18+ title(s) left out`);
for (const t of planned) console.log(`  [${t.why}] ${name(t)} - ${kind(t)}`);
console.log(`Preview:  ${pathToFileURL(join(OUT, "preview.html"))}`);
console.log(`WhatsApp: ${pathToFileURL(join(OUT, "whatsapp.html"))}`);
if (!SEND) {
  console.log("PREVIEW ONLY: nothing was sent.");
  process.exit(0);
}

// --- send -----------------------------------------------------------------------------
const envFile = new URL("../.env.local", import.meta.url);
const envText = existsSync(envFile) ? readFileSync(envFile, "utf8") : "";
const env = (key) => envText.match(new RegExp(`^\\s*${key}\\s*=\\s*(.*?)\\s*$`, "m"))?.[1].replace(/^["']|["']$/g, "") ?? "";
const TOKEN = env("TELEGRAM_BOT_TOKEN");
const CHANNEL = env("TELEGRAM_CHANNEL");
if (!TOKEN) fail("TELEGRAM_BOT_TOKEN is empty in .env.local");
if (!/^@[A-Za-z][A-Za-z0-9_]{3,31}$/.test(CHANNEL) && !/^-100\d+$/.test(CHANNEL)) {
  fail(`TELEGRAM_CHANNEL is "${CHANNEL}", not a channel username. Use the part after t.me/ in the channel's link, like @name (English letters, digits and _ only).`);
}

for (const { t, html, jpeg } of posts.slice(0, MAX)) {
  const form = new FormData();
  form.set("chat_id", CHANNEL);
  form.set("parse_mode", "HTML");
  form.set("caption", html);
  form.set("photo", new Blob([jpeg], { type: "image/jpeg" }), "poster.jpg");
  // Marked before sending: if the answer gets lost, the title is skipped rather than posted twice.
  state.posted[t.slug] = { day: today, ...(t.why === "trending" ? { trending: true } : {}) };
  saveState();
  let data;
  try {
    const res = await fetch(`https://api.telegram.org/bot${TOKEN}/sendPhoto`, { method: "POST", body: form, signal: AbortSignal.timeout(60000) });
    data = await res.json();
  } catch (e) {
    // Not e.message: it could show the address with the token.
    fail(`${name(t)}: no answer from Telegram (${e.name}). It may have been posted, so it won't be sent again; check the channel.`);
  }
  if (!data.ok) {
    delete state.posted[t.slug];
    saveState();
    fail(`${name(t)}: Telegram refused the post: ${data.description}`);
  }
  console.log(`  sent: ${name(t)}${data.result.chat.username ? ` https://t.me/${data.result.chat.username}/${data.result.message_id}` : ""}`);
  await new Promise((r) => setTimeout(r, 3000));
}
process.exit(0);
