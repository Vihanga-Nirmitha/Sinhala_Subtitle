// Helpers for converting English subtitles to Sinhala while keeping timings exact.
//
//   node scripts/subtitle-tools.mjs clean  <in.srt> <out.srt>       remove everything that is not dialogue
//   node scripts/subtitle-tools.mjs split  <clean.srt> <dir> [size]  write <dir>/en-001.srt ... (size cues each, default 120)
//   node scripts/subtitle-tools.mjs join   <dir> <out.srt>           join <dir>/si-*.srt into one file
//   node scripts/subtitle-tools.mjs verify <clean.srt> <sinhala.srt>  same cue count + identical timestamps + Sinhala text
//   node scripts/subtitle-tools.mjs name   <file name>               output file name with the language tag removed

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

// --- SRT parsing -------------------------------------------------------------
const TIME = /^\s*(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3})/;

function decode(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder("utf-16le").decode(buf);
  if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder("utf-16be").decode(buf);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder("windows-1252").decode(buf);
  }
}

const normTime = (t) => {
  const [hms, ms] = t.replace(".", ",").split(",");
  const [h, m, s] = hms.split(":");
  return `${h.padStart(2, "0")}:${m}:${s},${ms.padEnd(3, "0").slice(0, 3)}`;
};

/** Returns [{ start, end, lines[] }] */
export function parseSrt(text) {
  const cues = [];
  // Invisible text-direction marks hide "(sound)" cues and "NAME:" labels from the cleaner.
  text = text.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "");
  const rows = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n").split("\n");
  let cur = null;
  for (const row of rows) {
    const m = row.match(TIME);
    if (m) {
      // The previous line was probably the cue number - drop it from the previous cue's text.
      if (cur && cur.lines.length && /^\d+$/.test(cur.lines[cur.lines.length - 1].trim())) cur.lines.pop();
      cur = { start: normTime(m[1]), end: normTime(m[2]), lines: [] };
      cues.push(cur);
    } else if (cur && row.trim() !== "") {
      cur.lines.push(row.trim());
    } else if (cur && row.trim() === "" && cur.lines.length) {
      cur.lines.push(""); // block separator, trimmed below
    }
  }
  for (const c of cues) {
    while (c.lines.length && c.lines[c.lines.length - 1] === "") c.lines.pop();
    if (c.lines.length && /^\d+$/.test(c.lines[c.lines.length - 1])) c.lines.pop();
    c.lines = c.lines.filter((l) => l !== "");
  }
  return cues;
}

export function formatSrt(cues) {
  return cues.map((c, i) => `${i + 1}\n${c.start} --> ${c.end}\n${c.lines.join("\n")}\n`).join("\n");
}

const readSrt = (p) => parseSrt(decode(readFileSync(p)));

// --- cleaning ----------------------------------------------------------------
const AD = new RegExp(
  [
    "opensubtitles", "subscene", "yify", "yts\\.", "addic7ed", "podnapisi", "subdl", "subtitlecat",
    "www\\.", "https?:", "\\.(com|org|net|io|tv)\\b",
    "subtitles? (by|from|created|downloaded|ripped|synced|edited)", "sync(ed|hronized)? (and|&) correct",
    "synced by", "sync by", "resync", "corrected by", "ripped by", "encoded by", "translated by", "captioning",
    "captions? by", "advertise your product", "support us and become vip", "remove all ads", "@\\w{3,}",
  ].join("|"),
  "i",
);

function cleanLine(line) {
  let s = line
    .replace(/\{[^}]*\}/g, "") // ASS/position tags {\an8} {an8}
    .replace(/<[^>]+>/g, "") // HTML tags <i> <font>
    .replace(/\[[^\]]*\]/g, "") // [music] [door closes]
    .replace(/\([A-Z0-9 ,.'!?-]+\)/g, "") // (LAUGHS) (SIGHS)
    .replace(/^\s*-?\s*[A-Z][A-Z0-9 .'&-]{1,30}:\s*/, (m) => (m.trim().startsWith("-") ? "- " : "")); // JOHN: hello
  if (/^\s*\(.*\)\s*$/.test(s)) s = ""; // whole line in parentheses
  if (/[♪♫#]/.test(s)) s = ""; // song lyrics / music
  return s.replace(/\s+/g, " ").replace(/^\s*-\s*$/, "").trim();
}

export function cleanCues(cues) {
  const stats = { input: cues.length, ads: 0, empty: 0 };
  const out = [];
  for (const c of cues) {
    const text = c.lines.join(" ");
    if (AD.test(text)) {
      stats.ads++;
      continue;
    }
    // Sound descriptions can wrap across lines ("[music\ncontinues]") or be left unclosed.
    const joined = c.lines
      .join("\n")
      .replace(/\[[^\]]*\]/g, "")
      .replace(/\[[^\]\n]*$/gm, "")
      .replace(/^[^[\n]*\]/gm, "");
    let lines = joined.split("\n").map(cleanLine).filter(Boolean);
    // A single leftover dash line ("- Yes") is fine; a lone "-" is not.
    if (lines.length === 1) lines = [lines[0].replace(/^-\s+(?=\S)/, (m) => (c.lines.length > 1 ? m : ""))];
    if (!lines.length || !lines.join("").trim()) {
      stats.empty++;
      continue;
    }
    out.push({ start: c.start, end: c.end, lines });
  }
  stats.output = out.length;
  return { cues: out, stats };
}

// --- file naming ---------------------------------------------------------------
/** "Movie.2023.1080p.WEB-DL.English.srt" -> "Movie.2023.1080p.WEB-DL.srt" */
export function stripLangTag(fileName) {
  const ext = fileName.match(/\.[^.]+$/)?.[0] ?? ".srt";
  let base = fileName.slice(0, fileName.length - ext.length);
  const TAG = "(english|en[-_](?:us|gb|uk)|eng|en|sdh|cc)"; // longest first
  base = base
    // "en.hi" / "eng-hi": "hi" = hearing impaired only when it follows an English tag (alone it could mean Hindi)
    .replace(/([._\s-])(english|eng|en)[._\s-]hi(?=[._\s-]|$)/gi, "$1$2")
    .replace(new RegExp(`\\s*[\\[(]\\s*${TAG}\\s*[\\])]`, "gi"), "") // [English] (eng)
    .replace(new RegExp(`([._\\s-])${TAG}(?=([._\\s-]|$))`, "gi"), "$1") // .English. _en_ -eng
    .replace(/([._\s-])\1+/g, "$1") // collapse doubled separators
    .replace(/[._\s-]+$/, "");
  return `${base}${ext.toLowerCase() === ".srt" ? ".srt" : ext}`;
}

// --- commands ------------------------------------------------------------------
const [cmd, a, b, c] = process.argv.slice(2);
const fail = (msg) => {
  console.error(msg);
  process.exit(1);
};

switch (cmd) {
  case "clean": {
    if (!a || !b) fail("usage: clean <in.srt> <out.srt>");
    const { cues, stats } = cleanCues(readSrt(a));
    if (!cues.length) fail("No dialogue cues found - is this a valid SRT file?");
    writeFileSync(b, formatSrt(cues), "utf8");
    console.log(JSON.stringify({ file: basename(b), ...stats }));
    break;
  }
  case "split": {
    if (!a || !b) fail("usage: split <clean.srt> <dir> [size]");
    const size = Number(c ?? 120);
    const cues = readSrt(a);
    mkdirSync(b, { recursive: true });
    let parts = 0;
    for (let i = 0; i < cues.length; i += size) {
      parts++;
      writeFileSync(join(b, `en-${String(parts).padStart(3, "0")}.srt`), formatSrt(cues.slice(i, i + size)), "utf8");
    }
    console.log(JSON.stringify({ cues: cues.length, parts, size }));
    break;
  }
  case "join": {
    if (!a || !b) fail("usage: join <dir> <out.srt>");
    const parts = readdirSync(a).filter((f) => /^si-\d+\.srt$/.test(f)).sort();
    if (!parts.length) fail(`No si-NNN.srt files in ${a}`);
    const cues = parts.flatMap((f) => readSrt(join(a, f)));
    writeFileSync(b, formatSrt(cues), "utf8");
    console.log(JSON.stringify({ parts: parts.length, cues: cues.length, out: basename(b) }));
    break;
  }
  case "verify": {
    if (!a || !b) fail("usage: verify <clean-english.srt> <sinhala.srt>");
    const en = readSrt(a);
    const si = readSrt(b);
    const problems = [];
    if (en.length !== si.length) problems.push(`cue count differs: english ${en.length}, sinhala ${si.length}`);
    const n = Math.min(en.length, si.length);
    for (let i = 0; i < n && problems.length < 25; i++) {
      if (en[i].start !== si[i].start || en[i].end !== si[i].end) {
        problems.push(`#${i + 1}: time ${si[i].start} --> ${si[i].end} should be ${en[i].start} --> ${en[i].end}`);
      }
      const text = si[i].lines.join(" ");
      if (!text.trim()) problems.push(`#${i + 1}: empty text`);
      // Short chants / names ("Hukkum!", "Ved!") may stay as they are; 4+ English words means untranslated.
      else if (!/[඀-෿]/.test(text) && (text.match(/[A-Za-z]{2,}/g) ?? []).length >= 4) problems.push(`#${i + 1}: not translated: "${text.slice(0, 60)}"`);
      if (/<[^>]+>|\{\\/.test(text)) problems.push(`#${i + 1}: contains formatting tags`);
    }
    if (problems.length) {
      console.log(JSON.stringify({ ok: false, cues: si.length, problems }, null, 2));
      process.exit(1);
    }
    console.log(JSON.stringify({ ok: true, cues: si.length }));
    break;
  }
  case "name": {
    if (!a) fail("usage: name <file name>");
    console.log(stripLangTag(a));
    break;
  }
  default:
    fail("commands: clean | split | join | verify | name   (see the top of this file)");
}
