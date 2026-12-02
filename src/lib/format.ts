export function pad2(n: number | null | undefined): string {
  return String(n ?? 0).padStart(2, "0");
}

export function episodeCode(season: number | null, episode: number | null): string {
  if (season == null && episode == null) return "";
  return `S${pad2(season)}E${pad2(episode)}`;
}

/** URL segment of an episode page, e.g. "s01e03" (null for movies). */
export function episodeSlug(season: number | null, episode: number | null): string | null {
  if (season == null || episode == null) return null;
  return `s${pad2(season)}e${pad2(episode)}`;
}

/** "s01e03" / "S1E3" -> { season: 1, episode: 3 } */
export function parseEpisodeSlug(slug: string): { season: number; episode: number } | null {
  const m = /^s(\d{1,3})e(\d{1,4})$/i.exec(slug);
  return m ? { season: Number(m[1]), episode: Number(m[2]) } : null;
}

export function formatBytes(bytes: number): string {
  if (!bytes) return "-";
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export function formatDate(ms: number): string {
  if (!ms) return "";
  return new Date(ms).toISOString().slice(0, 10);
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** Detect season/episode from a file name like "Show.S01E05.srt" or "show 1x05.srt". */
export function parseEpisode(fileName: string): { season: number | null; episode: number | null } {
  const m = fileName.match(/S(\d{1,2})[ ._-]*E(\d{1,3})/i) || fileName.match(/\b(\d{1,2})x(\d{1,3})\b/i);
  if (!m) return { season: null, episode: null };
  return { season: Number(m[1]), episode: Number(m[2]) };
}
