import type { TitleType } from "./types";

export interface Category {
  slug: string;
  label: string;
  labelSi: string;
  group: "type" | "language" | "special";
}

export const CATEGORIES: Category[] = [
  { slug: "movies", label: "Movies", labelSi: "චිත්‍රපට", group: "type" },
  { slug: "tv-series", label: "TV Series", labelSi: "ටීවී කතාමාලා", group: "type" },
  { slug: "english", label: "English", labelSi: "ඉංග්‍රීසි", group: "language" },
  { slug: "hindi", label: "Hindi", labelSi: "හින්දි", group: "language" },
  { slug: "tamil", label: "Tamil", labelSi: "දෙමළ", group: "language" },
  { slug: "telugu", label: "Telugu", labelSi: "තෙළිඟු", group: "language" },
  { slug: "malayalam", label: "Malayalam", labelSi: "මලයාලම්", group: "language" },
  { slug: "kannada", label: "Kannada", labelSi: "කන්නඩ", group: "language" },
  { slug: "korean", label: "Korean", labelSi: "කොරියානු", group: "language" },
  { slug: "japanese", label: "Japanese", labelSi: "ජපන්", group: "language" },
  { slug: "chinese", label: "Chinese", labelSi: "චීන", group: "language" },
  { slug: "spanish", label: "Spanish", labelSi: "ස්පාඤ්ඤ", group: "language" },
  // Any language without its own category above (French, Thai, Turkish...).
  { slug: "other", label: "Other", labelSi: "වෙනත්", group: "language" },
  { slug: "anime", label: "Anime", labelSi: "ඇනිමේ", group: "special" },
  { slug: "adult", label: "18+", labelSi: "වැඩිහිටියන්ට", group: "special" },
];

export const LANGUAGES = CATEGORIES.filter((c) => c.group === "language");

export function getCategory(slug: string): Category | undefined {
  return CATEGORIES.find((c) => c.slug === slug);
}

export function typeCategory(type: TitleType): string {
  return type === "tv" ? "tv-series" : "movies";
}

export function buildCategories(input: {
  type: TitleType;
  language: string;
  anime?: boolean;
  adult?: boolean;
}): string[] {
  const cats = [typeCategory(input.type), input.language];
  if (input.anime) cats.push("anime");
  if (input.adult) cats.push("adult");
  return Array.from(new Set(cats.filter(Boolean)));
}

/** "Malayalam Movie", "Korean TV Series"; just "Movie" / "TV Series" when the language is unknown or "other". */
export function kindLabel(t: { type: TitleType; language: string }): string {
  const lang = t.language && t.language !== "other" ? getCategory(t.language)?.label : undefined;
  const kind = t.type === "tv" ? "TV Series" : "Movie";
  return lang ? `${lang} ${kind}` : kind;
}

/**
 * Categories linked from the header, homepage and footer. The 18+ category is left out of the links
 * (for Google AdSense review); /category/adult still works by URL. To show it again, use CATEGORIES.
 */
export const NAV_CATEGORIES = CATEGORIES.filter((c) => c.slug !== "adult");
