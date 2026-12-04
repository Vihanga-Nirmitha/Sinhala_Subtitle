export type TitleType = "movie" | "tv";

export interface Title {
  slug: string;
  type: TitleType;
  title: string;
  /** Optional Sinhala title */
  titleSi?: string;
  year?: number;
  /** Original language slug, e.g. "english", "hindi" */
  language: string;
  genres: string[];
  adult: boolean;
  /** Category slugs used for filtering (type + language + specials) */
  categories: string[];
  poster?: string;
  backdrop?: string;
  /** Sinhala description / plot */
  description: string;
  imdbId?: string;
  imdbRating?: number;
  runtime?: string;
  downloads: number;
  subtitleCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface Subtitle {
  id: string;
  titleSlug: string;
  /** Season & episode are set for TV series; each episode is its own file */
  season: number | null;
  episode: number | null;
  /** Release / version name, e.g. "1080p.BluRay.x264" */
  release: string;
  fileName: string;
  translator?: string;
  size: number;
  downloads: number;
  createdAt: number;
}

/** Lightweight entry stored in meta/searchIndex (one document = one Firestore read). */
export interface SearchEntry {
  slug: string;
  title: string;
  titleSi?: string;
  year?: number;
  type: TitleType;
  language: string;
  poster?: string;
  adult: boolean;
  updatedAt: number;
  /** TV: episodes with subtitles, "s01e03" -> newest upload time (ms). Lets the sitemap list
   *  episode pages without reading every subtitle document. */
  episodes?: Record<string, number>;
}
