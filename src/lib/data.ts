// Server-side data access. Falls back to sample data when Firebase isn't configured.
import { cache } from "react";
import {
  collection,
  count,
  doc,
  getAggregateFromServer,
  getDoc,
  getDocs,
  sum,
  increment,
  limit,
  orderBy,
  query,
  updateDoc,
  where,
  type DocumentSnapshot,
} from "firebase/firestore";
import { getDb, isFirebaseConfigured } from "./firebase";
import { SAMPLE_SRT, SAMPLE_SUBTITLES, SAMPLE_TITLES } from "./sample-data";
import type { SearchEntry, Subtitle, Title } from "./types";

function toTitle(snap: DocumentSnapshot): Title {
  const d = snap.data() ?? {};
  return {
    slug: snap.id,
    type: d.type === "tv" ? "tv" : "movie",
    title: d.title ?? snap.id,
    titleSi: d.titleSi || undefined,
    year: d.year || undefined,
    language: d.language ?? "english",
    genres: d.genres ?? [],
    adult: !!d.adult,
    categories: d.categories ?? [],
    poster: d.poster || undefined,
    backdrop: d.backdrop || undefined,
    description: d.description ?? "",
    imdbId: d.imdbId || undefined,
    imdbRating: d.imdbRating || undefined,
    runtime: d.runtime || undefined,
    downloads: d.downloads ?? 0,
    subtitleCount: d.subtitleCount ?? 0,
    createdAt: d.createdAt ?? 0,
    updatedAt: d.updatedAt ?? 0,
  };
}

function toSubtitle(snap: DocumentSnapshot): Subtitle {
  const d = snap.data() ?? {};
  return {
    id: snap.id,
    titleSlug: d.titleSlug,
    season: d.season ?? null,
    episode: d.episode ?? null,
    release: d.release ?? "",
    fileName: d.fileName ?? `${snap.id}.srt`,
    translator: d.translator || undefined,
    size: d.size ?? 0,
    downloads: d.downloads ?? 0,
    createdAt: d.createdAt ?? 0,
  };
}

/** Runs a Firestore query; logs errors (e.g. "missing index" links) instead of crashing the page. */
async function safe<T>(label: string, fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    console.error(`[data] ${label} failed:`, err);
    return fallback;
  }
}

export interface DownloadTotals {
  /** Sum of every subtitle's download counter. */
  totalDownloads: number;
  /** Number of subtitle files counted. */
  subtitles: number;
}

/** Total downloads across all subtitles, summed by Firestore on the server (no documents are read). */
export async function getDownloadTotals(): Promise<DownloadTotals | null> {
  if (!isFirebaseConfigured) {
    return { totalDownloads: SAMPLE_SUBTITLES.reduce((n, s) => n + (s.downloads ?? 0), 0), subtitles: SAMPLE_SUBTITLES.length };
  }
  return safe("download totals", async () => {
    const snap = await getAggregateFromServer(collection(getDb(), "subtitles"), {
      totalDownloads: sum("downloads"),
      subtitles: count(),
    });
    const d = snap.data();
    return { totalDownloads: d.totalDownloads ?? 0, subtitles: d.subtitles };
  }, null);
}

const byUpdated = (a: Title, b: Title) => b.updatedAt - a.updatedAt;
const byDownloads = (a: Title, b: Title) => b.downloads - a.downloads;

export const getLatestTitles = cache(async (n = 12): Promise<Title[]> => {
  if (!isFirebaseConfigured) return SAMPLE_TITLES.filter((t) => !t.adult).sort(byUpdated).slice(0, n);
  return safe("latest", async () => {
    const q = query(collection(getDb(), "titles"), where("adult", "==", false), orderBy("updatedAt", "desc"), limit(n));
    return (await getDocs(q)).docs.map(toTitle);
  }, []);
});

export const getPopularTitles = cache(async (n = 12): Promise<Title[]> => {
  if (!isFirebaseConfigured) return SAMPLE_TITLES.filter((t) => !t.adult).sort(byDownloads).slice(0, n);
  return safe("popular", async () => {
    const q = query(collection(getDb(), "titles"), where("adult", "==", false), orderBy("downloads", "desc"), limit(n));
    return (await getDocs(q)).docs.map(toTitle);
  }, []);
});

/** Latest titles in a category. Adult titles only appear in the "adult" category. */
export const getTitlesByCategory = cache(async (category: string, n = 60): Promise<Title[]> => {
  const keep = (t: Title) => (category === "adult" ? t.adult : !t.adult);
  if (!isFirebaseConfigured) {
    return SAMPLE_TITLES.filter((t) => t.categories.includes(category) && keep(t)).sort(byUpdated).slice(0, n);
  }
  return safe(`category:${category}`, async () => {
    const q = query(
      collection(getDb(), "titles"),
      where("categories", "array-contains", category),
      orderBy("updatedAt", "desc"),
      limit(n),
    );
    return (await getDocs(q)).docs.map(toTitle).filter(keep);
  }, []);
});

export const getTitle = cache(async (slug: string): Promise<Title | null> => {
  if (!isFirebaseConfigured) return SAMPLE_TITLES.find((t) => t.slug === slug) ?? null;
  return safe(`title:${slug}`, async () => {
    const snap = await getDoc(doc(getDb(), "titles", slug));
    return snap.exists() ? toTitle(snap) : null;
  }, null);
});

function sortSubtitles(list: Subtitle[]): Subtitle[] {
  return list.sort(
    (a, b) => (a.season ?? 0) - (b.season ?? 0) || (a.episode ?? 0) - (b.episode ?? 0) || b.createdAt - a.createdAt,
  );
}

export const getSubtitles = cache(async (slug: string): Promise<Subtitle[]> => {
  if (!isFirebaseConfigured) return sortSubtitles(SAMPLE_SUBTITLES.filter((s) => s.titleSlug === slug));
  return safe(`subtitles:${slug}`, async () => {
    const q = query(collection(getDb(), "subtitles"), where("titleSlug", "==", slug));
    return sortSubtitles((await getDocs(q)).docs.map(toSubtitle));
  }, []);
});

export const getSearchIndex = cache(async (): Promise<SearchEntry[]> => {
  if (!isFirebaseConfigured) {
    return SAMPLE_TITLES.map((t) => ({
      slug: t.slug, title: t.title, titleSi: t.titleSi, year: t.year, type: t.type,
      language: t.language, poster: t.poster, adult: t.adult, updatedAt: t.updatedAt,
    }));
  }
  return safe("searchIndex", async () => {
    const snap = await getDoc(doc(getDb(), "meta", "searchIndex"));
    return (snap.data()?.items as SearchEntry[] | undefined) ?? [];
  }, []);
});

/** Loads a subtitle file for download and bumps the download counters. */
export async function getSubtitleFileForDownload(
  id: string,
): Promise<{ meta: Subtitle; content: string } | null> {
  if (!isFirebaseConfigured) {
    const meta = SAMPLE_SUBTITLES.find((s) => s.id === id);
    return meta ? { meta, content: SAMPLE_SRT } : null;
  }
  const db = getDb();
  const [metaSnap, contentSnap] = await Promise.all([
    getDoc(doc(db, "subtitles", id)),
    getDoc(doc(db, "subtitleContents", id)),
  ]);
  if (!metaSnap.exists() || !contentSnap.exists()) return null;
  const meta = toSubtitle(metaSnap);

  await Promise.allSettled([
    updateDoc(doc(db, "subtitles", id), { downloads: increment(1) }),
    updateDoc(doc(db, "titles", meta.titleSlug), { downloads: increment(1) }),
  ]);
  return { meta, content: String(contentSnap.data()?.content ?? "") };
}
