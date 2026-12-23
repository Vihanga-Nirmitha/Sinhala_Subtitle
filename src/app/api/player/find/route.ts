import { after } from "next/server";
import { isBot } from "@/lib/bots";
import { getSearchIndex, getSubtitles } from "@/lib/data";
import { normalizeTitle, parseReleaseName, releaseScore } from "@/lib/release-name";
import { clientIp, rateLimit } from "@/lib/server/rateLimit";
import { logMissedSearch } from "@/lib/server/missedSearches";
import type { SearchEntry, Subtitle } from "@/lib/types";

// Subtitle lookup for the web player (/player). Three forms:
//   ?name=<video file name>  -> best matching titles with their subtitles, best first
//   ?q=<text>                -> titles whose name contains the text (manual search)
//   ?slug=<title slug>       -> one title with all its subtitles
// The video itself never reaches the server: only its file name, which is not logged. When nothing
// matches, the film's title alone goes to missedSearches, like a search with no results.

export const dynamic = "force-dynamic";

type TitleOut = { slug: string; title: string; year?: number; type: string; adult: boolean };
type SubOut = { id: string; season: number | null; episode: number | null; release: string; fileName: string; score?: number };

const titleOut = (e: SearchEntry): TitleOut => ({ slug: e.slug, title: e.title, year: e.year, type: e.type, adult: e.adult });
const subOut = (s: Subtitle, score?: number): SubOut => ({
  id: s.id, season: s.season, episode: s.episode, release: s.release, fileName: s.fileName, score,
});

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });

/** 0–100: how well an index entry's title fits the parsed title words. */
function titleScore(entry: SearchEntry, want: string, year?: number, tv?: boolean): number {
  const have = normalizeTitle(entry.title);
  if (!have || !want) return 0;
  let s = 0;
  if (have === want) s = 80;
  else if (have.replace(/^the /, "") === want.replace(/^the /, "")) s = 75;
  else if (have.startsWith(want + " ") || want.startsWith(have + " ")) s = 50;
  else {
    const a = new Set(want.split(" "));
    const b = have.split(" ");
    const common = b.filter((w) => a.has(w)).length;
    const ratio = common / Math.max(a.size, b.length);
    if (ratio < 0.6) return 0;
    s = Math.round(45 * ratio);
  }
  if (year && entry.year) s += entry.year === year ? 15 : Math.abs(entry.year - year) === 1 ? 5 : -30;
  if (tv !== undefined) s += (entry.type === "tv") === tv ? 5 : -10;
  return s;
}

export async function GET(req: Request) {
  if (isBot(req.headers.get("user-agent"))) return json({ error: "bots" }, 403);
  const limited = rateLimit("player-find", clientIp(req), 60, 5 * 60_000);
  if (!limited.ok) return json({ error: "Too many requests" }, 429);

  const url = new URL(req.url);
  const name = url.searchParams.get("name")?.slice(0, 300);
  const q = url.searchParams.get("q")?.slice(0, 80);
  const slug = url.searchParams.get("slug");
  const index = await getSearchIndex();

  if (slug) {
    if (!/^[a-z0-9-]{1,120}$/.test(slug)) return json({ error: "bad slug" }, 400);
    const entry = index.find((e) => e.slug === slug);
    if (!entry) return json({ error: "not found" }, 404);
    return json({ title: titleOut(entry), subs: (await getSubtitles(slug)).map((s) => subOut(s)) });
  }

  if (q) {
    const term = normalizeTitle(q);
    if (term.length < 2) return json({ titles: [] });
    const titles = index
      .filter((e) => normalizeTitle(e.title).includes(term) || (e.titleSi ?? "").includes(q.trim()))
      .slice(0, 20)
      .map(titleOut);
    return json({ titles });
  }

  if (name) {
    const parsed = parseReleaseName(name);
    const tv = parsed.episode !== undefined ? true : undefined;
    const ranked = index
      .map((e) => ({ e, s: titleScore(e, parsed.title, parsed.year, tv) }))
      .filter((x) => x.s >= 40)
      .sort((a, b) => b.s - a.s)
      .slice(0, 3);

    const results = await Promise.all(
      ranked.map(async ({ e, s }) => {
        let subs = await getSubtitles(e.slug);
        // A TV episode: only that episode's files (or the whole list if the file has no episode code).
        if (parsed.episode !== undefined) {
          const same = subs.filter((x) => x.season === (parsed.season ?? 1) && x.episode === parsed.episode);
          subs = same;
        }
        const scored = subs
          .map((x) => subOut(x, releaseScore(parsed.tokens, x.release || x.fileName)))
          .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
        return { title: titleOut(e), titleScore: s, subs: scored };
      }),
    );

    if (!ranked.length && parsed.title) {
      const ua = req.headers.get("user-agent") ?? "";
      const text = parsed.year ? `${parsed.title} ${parsed.year}` : parsed.title;
      after(() => logMissedSearch(text, ua));
    }
    return json({ parsed: { title: parsed.title, year: parsed.year, season: parsed.season, episode: parsed.episode }, results });
  }

  return json({ error: "name, q or slug required" }, 400);
}
