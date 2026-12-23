// Turns an .srt / .vtt / .ass subtitle file into timed cues for the web player.

export interface Cue {
  start: number; // seconds
  end: number;
  text: string;
}

const time = (h: string, m: string, s: string, ms: string) =>
  Number(h || 0) * 3600 + Number(m) * 60 + Number(s) + Number((ms + "00").slice(0, 3)) / 1000;

const clean = (t: string) =>
  t
    .replace(/\{[^}]*\}/g, "") // {\an8} and ASS override tags
    .replace(/<[^>]+>/g, "") // <i>, <font …>
    .replace(/\\N/gi, "\n")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n");

/** SRT and WebVTT: blocks of "start --> end" followed by text lines. */
function parseSrtVtt(src: string): Cue[] {
  const cues: Cue[] = [];
  const re = /(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})\s*-->\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})[^\n]*\n([\s\S]*?)(?=\n\s*\n|$)/g;
  for (const m of src.matchAll(re)) {
    const text = clean(m[9]);
    if (text) cues.push({ start: time(m[1], m[2], m[3], m[4]), end: time(m[5], m[6], m[7], m[8]), text });
  }
  return cues;
}

/** ASS / SSA: "Dialogue: layer,start,end,style,name,ml,mr,mv,effect,text". */
function parseAss(src: string): Cue[] {
  const cues: Cue[] = [];
  for (const line of src.split("\n")) {
    if (!line.startsWith("Dialogue:")) continue;
    const f = line.slice(9).split(",");
    if (f.length < 10) continue;
    const t = (s: string) => {
      const m = /(\d+):(\d{2}):(\d{2})[.](\d{1,3})/.exec(s.trim());
      return m ? time(m[1], m[2], m[3], m[4]) : NaN;
    };
    const text = clean(f.slice(9).join(","));
    const start = t(f[1]);
    const end = t(f[2]);
    if (text && Number.isFinite(start) && Number.isFinite(end)) cues.push({ start, end, text });
  }
  return cues;
}

export function parseSubtitle(content: string): Cue[] {
  const src = content.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const cues = /^\s*\[Script Info\]/i.test(src) || /\nDialogue:/.test(src) ? parseAss(src) : parseSrtVtt(src + "\n");
  return cues.sort((a, b) => a.start - b.start);
}

/** Index of the cue showing at time t (binary search on start), or -1. */
export function cueAt(cues: Cue[], t: number): number {
  let lo = 0;
  let hi = cues.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].start <= t) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  // Overlapping cues are rare; check a few before the last started one.
  for (let i = found; i >= 0 && i > found - 4; i--) if (cues[i].end > t) return i;
  return -1;
}

/** WebVTT text with every cue moved by `offset` seconds (for the iPhone's own full-screen player). */
export function toVtt(cues: Cue[], offset: number): string {
  const f = (s: number) => {
    const v = Math.max(0, s);
    const h = Math.floor(v / 3600);
    const m = Math.floor((v % 3600) / 60);
    const sec = (v % 60).toFixed(3).padStart(6, "0");
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${sec}`;
  };
  return (
    "WEBVTT\n\n" +
    cues
      .filter((c) => c.end + offset > 0)
      .map((c) => `${f(c.start + offset)} --> ${f(c.end + offset)}\n${c.text}`)
      .join("\n\n")
  );
}
