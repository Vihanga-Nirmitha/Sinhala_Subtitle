// Reads a video file name such as "The.Movie.2026.1080p.WEB-DL.x264-GROUP.mkv" or
// "Show.Name.S02E05.720p.HDTV.mkv" into a title, year, season/episode and release tokens.
// Used by the web player (/player) to find the matching subtitle. Shared by server and browser.

export interface ParsedRelease {
  /** Title words, lower case, e.g. "the movie" */
  title: string;
  year?: number;
  season?: number;
  episode?: number;
  /** Lower-case tokens after the title (resolution, source, codec, group), for comparing releases */
  tokens: string[];
}

// Words that mark the end of the title: quality, source, codec and similar release tags.
const STOP = new Set([
  "2160p", "1080p", "720p", "576p", "480p", "360p", "4k", "uhd", "hdr", "hdr10", "dv", "sdr",
  "web", "webdl", "webrip", "bluray", "bdrip", "brrip", "dvdrip", "dvdscr", "hdrip", "hdtv", "pdtv",
  "remux", "x264", "x265", "h264", "h265", "hevc", "avc", "xvid", "aac", "ac3", "dts", "ddp", "dd5",
  "atmos", "10bit", "proper", "repack", "extended", "unrated", "remastered", "imax", "internal",
  "limited", "multi", "dual", "nf", "amzn", "dsnp", "hmax", "atvp", "hulu", "zee5", "hotstar", "jiosaavn",
  "cam", "hdcam", "ts", "hdts", "tc", "predvd", "complete", "season", "esub", "esubs", "subs",
]);

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/\[[^\]]*\]|\([^)]*(?:rip|web|bluray|x26|hevc|p\))[^)]*\)/g, " ") // [tags] and (1080p WEB…)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/** "Movie.Name.2026.1080p.WEB-DL.mkv" -> { title: "movie name", year: 2026, tokens: [...] } */
export function parseReleaseName(fileName: string): ParsedRelease {
  const base = fileName.replace(/^.*[\\/]/, "").replace(/\.[a-z0-9]{2,4}$/i, "");
  const parts = words(base);
  const title: string[] = [];
  let year: number | undefined;
  let season: number | undefined;
  let episode: number | undefined;
  let i = 0;

  for (; i < parts.length; i++) {
    const w = parts[i];
    const se = /^s(\d{1,2})e(\d{1,3})(?:e\d{1,3})?$/.exec(w) ?? /^(\d{1,2})x(\d{1,3})$/.exec(w);
    if (se) {
      season = Number(se[1]);
      episode = Number(se[2]);
      i++;
      break;
    }
    // "S02 E05" written apart
    if (/^s\d{1,2}$/.test(w) && /^e\d{1,3}$/.test(parts[i + 1] ?? "")) {
      season = Number(w.slice(1));
      episode = Number(parts[i + 1].slice(1));
      i += 2;
      break;
    }
    // A year after at least one title word ends the title ("2012" alone can be the title).
    if (/^(19[3-9]\d|20[0-4]\d)$/.test(w) && title.length) {
      year = Number(w);
      i++;
      // A TV episode code may still follow the year: "Show 2024 S01E02".
      const next = parts[i] ?? "";
      const se2 = /^s(\d{1,2})e(\d{1,3})$/.exec(next);
      if (se2) {
        season = Number(se2[1]);
        episode = Number(se2[2]);
        i++;
      }
      break;
    }
    if (STOP.has(w) || /^\d{3,4}p$/.test(w)) break;
    title.push(w);
  }
  return { title: title.join(" "), year, season, episode, tokens: parts.slice(i) };
}

/** Lower-case letters/digits only, single spaces: "Spider-Man: No Way Home" -> "spider man no way home". */
export function normalizeTitle(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** How well a subtitle's release name fits the video's release tokens (higher is better). */
export function releaseScore(videoTokens: string[], release: string): number {
  if (!videoTokens.length || !release) return 0;
  const sub = new Set(words(release));
  const norm = (t: string) => (t === "webdl" ? "web" : t);
  let score = 0;
  for (const t of videoTokens) {
    if (sub.has(t) || sub.has(norm(t))) score += /^\d{3,4}p$/.test(t) ? 1 : t.length > 3 ? 3 : 2;
  }
  // Same source family matters most for timing: WEB vs BluRay vs HDTV.
  const family = (set: Set<string> | string[]) => {
    const has = (x: string) => (set instanceof Set ? set.has(x) : set.includes(x));
    if (has("bluray") || has("bdrip") || has("brrip") || has("remux")) return "bluray";
    if (has("web") || has("webdl") || has("webrip")) return "web";
    if (has("hdtv")) return "hdtv";
    return "";
  };
  const a = family(videoTokens);
  const b = family(sub);
  if (a && a === b) score += 5;
  return score;
}
