// Demo data shown when Firebase is not configured. Safe to delete once you go live.
import { buildCategories } from "./categories";
import type { Subtitle, Title, TitleType } from "./types";

const DAY = 86_400_000;
const BASE = Date.UTC(2026, 10, 28);

type Seed = {
  slug: string;
  type: TitleType;
  title: string;
  year: number;
  language: string;
  genres: string[];
  description: string;
  downloads: number;
  ageDays: number;
  imdbRating?: number;
  runtime?: string;
  adult?: boolean;
  anime?: boolean;
  episodes?: number;
};

const seeds: Seed[] = [
  {
    slug: "inception-2010", type: "movie", title: "Inception", year: 2010, language: "english",
    genres: ["Action", "Sci-Fi"], downloads: 15420, ageDays: 1, imdbRating: 8.8, runtime: "2h 28m",
    description: "සිහින තුළට ඇතුළු වී රහස් සොරකම් කරන දක්ෂ හොරෙකු වන ඩොම් කොබ්ට, කෙනෙකුගේ මනසේ අදහසක් රෝපණය කිරීමේ අපහසුම මෙහෙයුම භාර දෙනු ලබයි.",
  },
  {
    slug: "interstellar-2014", type: "movie", title: "Interstellar", year: 2014, language: "english",
    genres: ["Adventure", "Drama", "Sci-Fi"], downloads: 22310, ageDays: 3, imdbRating: 8.7, runtime: "2h 49m",
    description: "මිහිතලය විනාශයේ අද්දර සිටින අනාගතයක, මනුෂ්‍ය වර්ගයා සඳහා නව නිවහනක් සොයා ගගනගාමී කණ්ඩායමක් අභ්‍යවකාශයේ ගැඹුරට ගමන් කරයි.",
  },
  {
    slug: "oppenheimer-2023", type: "movie", title: "Oppenheimer", year: 2023, language: "english",
    genres: ["Biography", "Drama", "History"], downloads: 18200, ageDays: 6, imdbRating: 8.3, runtime: "3h 00m",
    description: "පරමාණු බෝම්බයේ පියා ලෙස හැඳින්වෙන ජේ. රොබට් ඕපන්හයිමර්ගේ ජීවිතය සහ මෑන්හැටන් ව්‍යාපෘතිය පිළිබඳ කතාව.",
  },
  {
    slug: "3-idiots-2009", type: "movie", title: "3 Idiots", year: 2009, language: "hindi",
    genres: ["Comedy", "Drama"], downloads: 30110, ageDays: 2, imdbRating: 8.4, runtime: "2h 50m",
    description: "ඉංජිනේරු විද්‍යාලයක මිතුරන් තිදෙනෙකුගේ විනෝදජනක මෙන්ම හදවත ස්පර්ශ කරන කතාවක්.",
  },
  {
    slug: "jawan-2023", type: "movie", title: "Jawan", year: 2023, language: "hindi",
    genres: ["Action", "Thriller"], downloads: 12050, ageDays: 9, imdbRating: 7.0, runtime: "2h 49m",
    description: "සමාජයේ අසාධාරණයට එරෙහිව නැගී සිටින මිනිසෙකුගේ ක්‍රියාදාම කතාවක්.",
  },
  {
    slug: "leo-2023", type: "movie", title: "Leo", year: 2023, language: "tamil",
    genres: ["Action", "Crime"], downloads: 9800, ageDays: 4, imdbRating: 7.2, runtime: "2h 44m",
    description: "කඳුකර නගරයක සාමකාමීව ජීවත් වන කෝපි කඩ හිමියෙකුගේ අතීතය ඔහු පසුපස හඹා එයි.",
  },
  {
    slug: "rrr-2022", type: "movie", title: "RRR", year: 2022, language: "telugu",
    genres: ["Action", "Drama"], downloads: 14700, ageDays: 12, imdbRating: 7.8, runtime: "3h 07m",
    description: "1920 ගණන්වල බ්‍රිතාන්‍ය පාලනයට එරෙහිව සටන් කළ විප්ලවවාදීන් දෙදෙනෙකුගේ මිත්‍රත්වය පිළිබඳ මහා පරිමාණ ක්‍රියාදාම චිත්‍රපටයක්.",
  },
  {
    slug: "breaking-bad-2008", type: "tv", title: "Breaking Bad", year: 2008, language: "english",
    genres: ["Crime", "Drama"], downloads: 41200, ageDays: 0, imdbRating: 9.5, episodes: 7,
    description: "පිළිකා රෝගයට ගොදුරු වූ රසායන විද්‍යා ගුරුවරයෙකු තම පවුලේ අනාගතය වෙනුවෙන් මත්ද්‍රව්‍ය නිෂ්පාදනයට යොමු වෙයි.",
  },
  {
    slug: "squid-game-2021", type: "tv", title: "Squid Game", year: 2021, language: "korean",
    genres: ["Drama", "Thriller"], downloads: 27600, ageDays: 5, imdbRating: 8.0, episodes: 9,
    description: "ණය බරින් පීඩිත සිය ගණනක් දෙනා විශාල මුදල් ත්‍යාගයක් සඳහා මාරාන්තික ළමා ක්‍රීඩා තරඟයකට සහභාගී වෙති.",
  },
  {
    slug: "sample-anime-series-2024", type: "tv", title: "Sample Anime Series", year: 2024, language: "japanese",
    genres: ["Animation", "Fantasy"], downloads: 5400, ageDays: 7, anime: true, episodes: 4,
    description: "මායාවන්ගෙන් පිරුණු ලෝකයක තරුණ වීරයෙකුගේ ත්‍රාසජනක ගමන පිළිබඳ ඇනිමේ කතාමාලාවකි.",
  },
  {
    slug: "sample-adult-drama-2024", type: "movie", title: "Sample Adult Drama", year: 2024, language: "english",
    genres: ["Drama"], downloads: 3100, ageDays: 8, adult: true,
    description: "වැඩිහිටි ප්‍රේක්ෂකයින් සඳහා පමණක් වූ නාට්‍යමය චිත්‍රපටයකි.",
  },
];

export const SAMPLE_TITLES: Title[] = seeds.map((s) => ({
  slug: s.slug,
  type: s.type,
  title: s.title,
  year: s.year,
  language: s.language,
  genres: s.genres,
  adult: !!s.adult,
  categories: buildCategories({ type: s.type, language: s.language, anime: s.anime, adult: s.adult }),
  description: s.description,
  imdbRating: s.imdbRating,
  runtime: s.runtime,
  downloads: s.downloads,
  subtitleCount: s.episodes ?? 2,
  createdAt: BASE - (s.ageDays + 30) * DAY,
  updatedAt: BASE - s.ageDays * DAY,
}));

export const SAMPLE_SUBTITLES: Subtitle[] = seeds.flatMap((s): Subtitle[] => {
  const base = s.title.replace(/[^A-Za-z0-9]+/g, ".");
  if (s.type === "tv") {
    return Array.from({ length: s.episodes ?? 1 }, (_, i) => ({
      id: `${s.slug}-s01e${i + 1}`,
      titleSlug: s.slug,
      season: 1,
      episode: i + 1,
      release: "720p.WEB-DL",
      fileName: `${base}.S01E${String(i + 1).padStart(2, "0")}.Sinhala.srt`,
      translator: "Demo Translator",
      size: 42_000 + i * 900,
      downloads: Math.round(s.downloads / (i + 2)),
      createdAt: BASE - (s.ageDays + i) * DAY,
    }));
  }
  return ["1080p.BluRay.x264", "720p.WEB-DL"].map((release, i) => ({
    id: `${s.slug}-${i}`,
    titleSlug: s.slug,
    season: null,
    episode: null,
    release,
    fileName: `${base}.${s.year}.${release}.Sinhala.srt`,
    translator: "Demo Translator",
    size: 85_000 - i * 3000,
    downloads: Math.round(s.downloads / (i + 1.5)),
    createdAt: BASE - s.ageDays * DAY,
  }));
});

export const SAMPLE_SRT = `1
00:00:01,000 --> 00:00:04,000
මෙය නියැදි සිංහල උපසිරැසි ගොනුවකි.

2
00:00:04,500 --> 00:00:08,000
Firebase සම්බන්ධ කළ පසු සැබෑ ගොනු මෙහි පෙන්වනු ඇත.
`;
