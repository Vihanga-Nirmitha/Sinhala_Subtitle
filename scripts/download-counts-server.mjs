// Local helper for C:\Users\PC\Documents\subtitle\index.html (the "Site downloads" chart).
//
//   node scripts/download-counts-server.mjs        (or: npm run download-counts)
//   then open http://127.0.0.1:4310/
//
// Every time the page loads it calls POST /reading: this server reads the live total from
// <host>/api/stats/downloads, appends a row to download-counts.csv (the file Excel opens),
// rewrites download-counts.js (the copy index.html reads when opened straight from disk) and
// returns the whole CSV for the chart. Listens on 127.0.0.1 only.
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";

const DOCS = process.env.SUBTITLE_DOCS || "C:\\Users\\PC\\Documents\\subtitle";
const HOST_SITE = process.env.HOST_SITE || "https://www.sinhalasubtitle.com";
const PORT = Number(process.env.PORT || 4310);
const CSV = path.join(DOCS, "download-counts.csv");
const JS = path.join(DOCS, "download-counts.js");
const HEADER = "timestamp,totalDownloads,subtitles";
// The API is cached for 5 minutes: a reload inside that window gets the same numbers, so it adds no row.
const SAME_READING_MS = 5 * 60 * 1000;

const pad = (n) => String(n).padStart(2, "0");
const stamp = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

async function readCsv() {
  try { return await fs.readFile(CSV, "utf8"); } catch (e) { if (e.code === "ENOENT") return ""; throw e; }
}

function lastRow(text) {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return null;
  const [t, dl, sub] = lines[lines.length - 1].split(",");
  const m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/);
  const when = m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) : null;
  return { when, dl: Number(dl), sub: Number(sub) };
}

async function takeReading() {
  const res = await fetch(`${HOST_SITE}/api/stats/downloads`, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw Object.assign(new Error(`${HOST_SITE}/api/stats/downloads answered ${res.status}`), { status: 502 });
  const { totalDownloads, subtitles } = await res.json();
  const now = new Date();
  const reading = { timestamp: stamp(now), totalDownloads, subtitles };

  let text = await readCsv();
  const last = lastRow(text);
  const same = last && last.dl === totalDownloads && last.sub === subtitles && last.when && now - last.when < SAME_READING_MS;
  let saved = false, warning = null;
  if (!same) {
    let add = "";
    if (!text) add = "\uFEFF" + HEADER + "\r\n";
    else if (!/\n$/.test(text)) add = "\r\n";
    add += `${reading.timestamp},${totalDownloads},${subtitles}\r\n`;
    try {
      await fs.appendFile(CSV, add, "utf8");
      text += add;
      saved = true;
    } catch (e) {
      // Excel locks the CSV while it is open.
      warning = e.code === "EBUSY" || e.code === "EPERM"
        ? "download-counts.csv is open in another program (Excel?); close it and reload to save this reading."
        : `Could not write download-counts.csv: ${e.message}`;
      text += `${reading.timestamp},${totalDownloads},${subtitles}\r\n`; // still show it in the chart
    }
  }
  if (saved) {
    const csvOnly = text.replace(/^\uFEFF/, "");
    await fs.writeFile(JS, `\uFEFFwindow.DOWNLOAD_COUNTS_CSV = ${JSON.stringify(csvOnly)};\r\n`, "utf8").catch(() => {});
  }
  return { reading, saved, duplicate: !!same, warning, csv: text };
}

const FILES = { "/": "index.html", "/index.html": "index.html", "/download-counts.csv": "download-counts.csv", "/download-counts.js": "download-counts.js" };
const TYPES = { ".html": "text/html; charset=utf-8", ".csv": "text/csv; charset=utf-8", ".js": "text/javascript; charset=utf-8" };

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  // The page may also be opened from disk (file://, Origin "null"); allow that and this server's own origin only.
  const origin = req.headers.origin;
  if (origin === "null" || origin === `http://127.0.0.1:${PORT}` || origin === `http://localhost:${PORT}`) {
    res.setHeader("Access-Control-Allow-Origin", origin);
  } else if (origin) {
    res.writeHead(403).end();
    return;
  }
  try {
    if (req.method === "OPTIONS") { res.setHeader("Access-Control-Allow-Methods", "POST"); res.writeHead(204).end(); return; }
    if (url.pathname === "/reading" && req.method === "POST") {
      const out = await takeReading();
      console.log(`${out.reading.timestamp}  ${out.reading.totalDownloads} downloads, ${out.reading.subtitles} subtitles  ${out.saved ? "saved" : out.duplicate ? "(same as last reading, not added)" : "NOT saved: " + out.warning}`);
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(out));
      return;
    }
    const file = FILES[url.pathname];
    if (req.method === "GET" && file) {
      const body = await fs.readFile(path.join(DOCS, file));
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file)], "Cache-Control": "no-store" }).end(body);
      return;
    }
    res.writeHead(404).end("Not found");
  } catch (e) {
    console.error(e.message);
    res.writeHead(e.status || 500, { "Content-Type": "application/json" }).end(JSON.stringify({ error: e.message }));
  }
}).listen(PORT, "127.0.0.1", () => {
  console.log(`Site downloads: http://127.0.0.1:${PORT}/  (CSV: ${CSV}, live data: ${HOST_SITE})`);
});
