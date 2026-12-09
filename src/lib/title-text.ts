// Text built from a title's details for its public pages: the details list, a Sinhala summary of
// what the page offers and the video versions the subtitles match. Gives every page its own
// readable content instead of only a file list.
import { getCategory } from "./categories";
import type { Subtitle, Title } from "./types";

const MONTHS_SI = ["ජනවාරි", "පෙබරවාරි", "මාර්තු", "අප්‍රේල්", "මැයි", "ජූනි", "ජූලි", "අගෝස්තු", "සැප්තැම්බර්", "ඔක්තෝබර්", "නොවැම්බර්", "දෙසැම්බර්"];

/** "2020-04-03" -> "2020 අප්‍රේල් 3" */
export function siDate(iso?: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  if (!m) return "";
  return `${m[1]} ${MONTHS_SI[Number(m[2]) - 1] ?? ""} ${Number(m[3])}`;
}

/** "2h 44m" -> "PT2H44M" (schema.org duration) */
export function isoDuration(runtime?: string): string | undefined {
  const m = /^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?/i.exec(runtime ?? "");
  if (!m || (!m[1] && !m[2])) return undefined;
  return `PT${m[1] ? `${Number(m[1])}H` : ""}${m[2] ? `${Number(m[2])}M` : ""}`;
}

const KINDS: [RegExp, string][] = [
  [/blu-?ray|bdrip|brrip|bdremux/i, "BluRay"],
  [/web-?dl|\b(amzn|nf|dsnp|hmax|atvp|jhs|zee5|hotstar|sonyliv)\b/i, "WEB-DL"],
  [/web-?rip/i, "WEBRip"],
  [/\bweb\b/i, "WEB"],
  [/hdtv/i, "HDTV"],
  [/dvd-?rip|dvdscr/i, "DVDRip"],
  [/hd-?rip/i, "HDRip"],
  [/hd-?ts|telesync|\bts\b|hd-?tc|\btc\b|cam\b|hdcam|pre-?dvd/i, "Theatre copy (CAM/TS)"],
];

/** The kinds of video the subtitles were made for, e.g. ["WEB-DL", "BluRay"]. */
export function versionKinds(subs: Subtitle[]): string[] {
  const found = new Set<string>();
  for (const s of subs) {
    const text = `${s.release} ${s.fileName}`;
    const kind = KINDS.find(([re]) => re.test(text));
    if (kind) found.add(kind[1]);
  }
  return [...found];
}

export function languageSi(t: Title): string | undefined {
  return t.language && t.language !== "other" ? getCategory(t.language)?.labelSi : undefined;
}

const list = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} සහ ${names[names.length - 1]}` : names[0] ?? "");

/** "ගොනුවක්" / "ගොනු 3ක්" */
export const filesSi = (n: number) => (n === 1 ? "ගොනුවක්" : `ගොනු ${n}ක්`);

/** A short Sinhala paragraph about this title's page: what it is, who made it, what is offered. */
export function titleSummary(t: Title, subs: Subtitle[], name: string): string {
  const lang = languageSi(t);
  const kind = t.type === "tv" ? "කතාමාලාව" : "චිත්‍රපටය";
  const intro = `${name}${lang ? ` ${lang}` : ""} ${kind}`;
  const parts: string[] = [];
  if (t.director?.length) parts.push(`${intro} ${list(t.director)} විසින් අධ්‍යක්ෂණය කර ඇත.`);
  if (t.cast?.length) parts.push(`${list(t.cast.slice(0, 3))} ඇතුළු පිරිසක් ${t.director?.length ? "එහි" : `${name}${lang ? ` ${lang}` : ""} ${t.type === "tv" ? "කතාමාලාවේ" : "චිත්‍රපටයේ"}`} රඟපායි.`);
  if (t.released) {
    const future = t.released > new Date().toISOString().slice(0, 10);
    const verb = t.type === "tv" ? (future ? "විකාශය ආරම්භ වේ" : "විකාශය ආරම්භ විය") : future ? "නිකුත් වේ" : "නිකුත් විය";
    parts.push(`එය ${siDate(t.released)} දින ${verb}.`);
  }

  if (!subs.length) {
    parts.push(`${name} සඳහා සිංහල උපසිරැසි තවම එක් කර නැත. ඒවා ලැබුණු වහාම මෙම පිටුවේ නොමිලේ බාගත කිරීමට ලබා දෙනු ඇත.`);
    return parts.join(" ");
  }
  const kinds = versionKinds(subs);
  if (t.type === "tv") {
    const seasons = [...new Set(subs.map((s) => s.season).filter((s): s is number => s != null))].sort((a, b) => a - b);
    const eps = new Set(subs.map((s) => `${s.season}-${s.episode}`)).size;
    parts.push(
      `මෙහි ${name} කතාමාලාවේ Season ${list(seasons.length ? seasons.map(String) : ["1"])} හි කථාංග ${eps}ක් සඳහා සිංහල උපසිරැසි (Sinhala subtitles) ඇත.`,
    );
  } else {
    parts.push(`මෙහි ${name} සඳහා සිංහල උපසිරැසි ${filesSi(subs.length)} (Sinhala subtitles) ඇත.`);
  }
  if (kinds.length) parts.push(`${subs.length === 1 ? "එය" : "ඒවා"} ${list(kinds)} වීඩියෝ පිටපත් වලට ගැලපෙන පරිදි සකසා ඇත.`);
  parts.push("සියලුම ගොනු .srt ආකාරයෙන් නොමිලේ බාගත කර VLC, MX Player වැනි ඕනෑම ප්ලේයරයක භාවිතා කළ හැක.");
  return parts.join(" ");
}
