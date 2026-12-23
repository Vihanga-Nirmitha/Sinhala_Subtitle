// Server-side data access, through the Firebase Admin SDK: browsers have no read access to
// Firestore (see firestore.rules), so every public read and the download counter go through here.
// Falls back to sample data when the service account key isn't set.
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { AggregateField, FieldPath, type DocumentData } from "firebase-admin/firestore";
import { adminDb, FieldValue, titleTag } from "./server/admin";
import { SAMPLE_SRT, SAMPLE_SUBTITLES, SAMPLE_TITLES } from "./sample-data";
import type { SearchEntry, Subtitle, Title } from "./types";

const isFirebaseConfigured = Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_KEY?.trim());

/** What toTitle / toSubtitle need from a Firestore document. */
type Snap = { id: string; data(): DocumentData | undefined };

function toTitle(snap: Snap): Title {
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
    director: Array.isArray(d.director) && d.director.length ? d.director : undefined,
    cast: Array.isArray(d.cast) && d.cast.length ? d.cast : undefined,
    released: d.released || undefined,
    episodeInfo: d.episodeInfo && typeof d.episodeInfo === "object" ? d.episodeInfo : undefined,
    downloads: d.downloads ?? 0,
    subtitleCount: d.subtitleCount ?? 0,
    createdAt: d.createdAt ?? 0,
    updatedAt: d.updatedAt ?? 0,
  };
}

function toSubtitle(snap: Snap): Subtitle {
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
    const snap = await adminDb()
      .collection("subtitles")
      .aggregate({ totalDownloads: AggregateField.sum("downloads"), subtitles: AggregateField.count() })
      .get();
    const d = snap.data();
    return { totalDownloads: d.totalDownloads ?? 0, subtitles: d.subtitles };
  }, null);
}

const byUpdated = (a: Title, b: Title) => b.updatedAt - a.updatedAt;
const byDownloads = (a: Title, b: Title) => b.downloads - a.downloads;

export const getLatestTitles = cache(async (n = 12): Promise<Title[]> => {
  if (!isFirebaseConfigured) return SAMPLE_TITLES.filter((t) => !t.adult).sort(byUpdated).slice(0, n);
  return safe("latest", async () => {
    const q = adminDb().collection("titles").where("adult", "==", false).orderBy("updatedAt", "desc").limit(n);
    return (await q.get()).docs.map(toTitle);
  }, []);
});

/**
 * Most downloaded titles. Titles no longer keep their own download counter (one write less per
 * download), so this adds up the most downloaded subtitle files per title: the top POPULAR_SCAN
 * files cover the popular titles well. Reads: POPULAR_SCAN subtitle docs + up to 30 title docs,
 * only when the home page is rebuilt (after an upload).
 */
const POPULAR_SCAN = 150;
export const getPopularTitles = cache(async (n = 12): Promise<Title[]> => {
  if (!isFirebaseConfigured) return SAMPLE_TITLES.filter((t) => !t.adult).sort(byDownloads).slice(0, n);
  return safe("popular", async () => {
    const db = adminDb();
    const subs = await db.collection("subtitles").orderBy("downloads", "desc").limit(POPULAR_SCAN).get();
    const totals = new Map<string, number>();
    for (const d of subs.docs) {
      const { titleSlug, downloads } = d.data();
      if (titleSlug) totals.set(titleSlug, (totals.get(titleSlug) ?? 0) + (downloads ?? 0));
    }
    // Firestore "in" takes at most 30 ids; extra candidates make up for adult titles filtered out.
    const top = [...totals].sort((a, b) => b[1] - a[1]).slice(0, 30);
    if (!top.length) return [];
    const snap = await db.collection("titles").where(FieldPath.documentId(), "in", top.map(([slug]) => slug)).get();
    const bySlug = new Map(snap.docs.map((d) => [d.id, toTitle(d)]));
    return top
      .map(([slug, total]) => bySlug.get(slug) && { ...bySlug.get(slug)!, downloads: total })
      .filter((t): t is Title => !!t && !t.adult)
      .slice(0, n);
  }, []);
});

/** Latest titles in a category. Adult titles only appear in the "adult" category. */
export const getTitlesByCategory = cache(async (category: string, n = 60): Promise<Title[]> => {
  const keep = (t: Title) => (category === "adult" ? t.adult : !t.adult);
  if (!isFirebaseConfigured) {
    return SAMPLE_TITLES.filter((t) => t.categories.includes(category) && keep(t)).sort(byUpdated).slice(0, n);
  }
  return safe(`category:${category}`, async () => {
    const q = adminDb()
      .collection("titles")
      .where("categories", "array-contains", category)
      .orderBy("updatedAt", "desc")
      .limit(n);
    return (await q.get()).docs.map(toTitle).filter(keep);
  }, []);
});

export const getTitle = cache(async (slug: string): Promise<Title | null> => {
  if (!isFirebaseConfigured) return SAMPLE_TITLES.find((t) => t.slug === slug) ?? null;
  return safe(`title:${slug}`, async () => {
    const snap = await adminDb().doc(`titles/${slug}`).get();
    return snap.exists ? toTitle(snap) : null;
  }, null);
});

function sortSubtitles(list: Subtitle[]): Subtitle[] {
  return list.sort(
    (a, b) => (a.season ?? 0) - (b.season ?? 0) || (a.episode ?? 0) - (b.episode ?? 0) || b.createdAt - a.createdAt,
  );
}

/**
 * All subtitles of a title. Every episode page of a series needs this list, so it is kept in Next's
 * data cache: a series with 300 files costs 300 reads once, not 300 reads for each of its 300 pages.
 * Cleared by revalidateTitle() on uploads and edits. The download counts in it are as old as the entry.
 */
export const getSubtitles = cache(async (slug: string): Promise<Subtitle[]> => {
  if (!isFirebaseConfigured) return sortSubtitles(SAMPLE_SUBTITLES.filter((s) => s.titleSlug === slug));
  // safe() stays outside the cache, so a failed query is never stored as an empty list.
  const load = unstable_cache(
    async () => {
      const q = adminDb().collection("subtitles").where("titleSlug", "==", slug);
      return sortSubtitles((await q.get()).docs.map(toSubtitle));
    },
    ["subtitles", slug],
    { tags: [titleTag(slug)], revalidate: false },
  );
  return safe(`subtitles:${slug}`, load, []);
});

export const getSearchIndex = cache(async (): Promise<SearchEntry[]> => {
  if (!isFirebaseConfigured) {
    return SAMPLE_TITLES.map((t) => ({
      slug: t.slug, title: t.title, titleSi: t.titleSi, year: t.year, type: t.type,
      language: t.language, poster: t.poster, adult: t.adult, updatedAt: t.updatedAt,
    }));
  }
  return safe("searchIndex", async () => {
    const snap = await adminDb().doc("meta/searchIndex").get();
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
  const db = adminDb();
  const [metaSnap, contentSnap] = await Promise.all([
    db.doc(`subtitles/${id}`).get(),
    db.doc(`subtitleContents/${id}`).get(),
  ]);
  if (!metaSnap.exists || !contentSnap.exists) return null;
  const meta = toSubtitle(metaSnap);

  // Only the file's own counter: titles' totals are added up from these when needed (getPopularTitles).
  await db.doc(`subtitles/${id}`).update({ downloads: FieldValue.increment(1) }).catch((err) =>
    console.error("[data] download counter failed:", err),
  );
  return { meta, content: String(contentSnap.data()?.content ?? "") };
}
