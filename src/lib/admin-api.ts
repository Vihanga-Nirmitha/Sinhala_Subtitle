// Client-side write operations used by the /admin panel (protected by Firestore rules).
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  runTransaction,
  setDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { getDb } from "./firebase";
import { episodeSlug } from "./format";
import type { SearchEntry, Subtitle, Title } from "./types";

export type TitleInput = Omit<Title, "downloads" | "subtitleCount" | "createdAt" | "updatedAt">;

/** Firestore rejects `undefined` values, so strip them. */
function clean<T extends object>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

export async function loadSearchIndex(): Promise<SearchEntry[]> {
  const snap = await getDoc(doc(getDb(), "meta", "searchIndex"));
  return (snap.data()?.items as SearchEntry[] | undefined) ?? [];
}

async function updateSearchIndex(mutate: (items: SearchEntry[]) => SearchEntry[]) {
  const db = getDb();
  const ref = doc(db, "meta", "searchIndex");
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const items = (snap.data()?.items as SearchEntry[] | undefined) ?? [];
    tx.set(ref, { items: mutate(items) });
  });
}

/**
 * Public pages are only rebuilt when something changes (no timed refresh), so after every change
 * made here ask the server to rebuild the pages of this title. Never throws: the change itself is
 * saved; at worst the site shows it after the next upload.
 */
async function refreshSite(slug: string): Promise<void> {
  try {
    const token = await getAuth().currentUser?.getIdToken();
    if (!token) return;
    await fetch("/api/admin/revalidate", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ slug }),
    });
  } catch (err) {
    console.error("[admin] page refresh failed", err);
  }
}

/** "s01e03" -> newest upload time, from a title's subtitle list (for the sitemap). */
function episodeMap(subs: Subtitle[]): Record<string, number> | undefined {
  const map: Record<string, number> = {};
  for (const s of subs) {
    const ep = episodeSlug(s.season ?? null, s.episode ?? null);
    if (ep) map[ep] = Math.max(map[ep] ?? 0, s.createdAt ?? 0);
  }
  return Object.keys(map).length ? map : undefined;
}

export async function loadTitle(slug: string): Promise<Title | null> {
  const snap = await getDoc(doc(getDb(), "titles", slug));
  return snap.exists() ? ({ slug: snap.id, ...snap.data() } as Title) : null;
}

export async function saveTitle(input: TitleInput): Promise<void> {
  const db = getDb();
  const ref = doc(db, "titles", input.slug);
  const existing = await getDoc(ref);
  const now = Date.now();
  const { slug, ...fields } = input;
  const data: Record<string, unknown> = clean({ ...fields, updatedAt: now });
  if (!existing.exists()) Object.assign(data, { createdAt: now, downloads: 0, subtitleCount: 0 });
  await setDoc(ref, data, { merge: true });

  const entry: SearchEntry = clean({
    slug,
    title: input.title,
    titleSi: input.titleSi,
    year: input.year,
    type: input.type,
    language: input.language,
    poster: input.poster,
    adult: input.adult,
    updatedAt: now,
  });
  await updateSearchIndex((items) => {
    const old = items.find((i) => i.slug === slug);
    return [old?.episodes ? { ...entry, episodes: old.episodes } : entry, ...items.filter((i) => i.slug !== slug)];
  });
  await refreshSite(slug);
}

export async function listSubtitles(slug: string): Promise<Subtitle[]> {
  const snap = await getDocs(query(collection(getDb(), "subtitles"), where("titleSlug", "==", slug)));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }) as Subtitle)
    .sort((a, b) => (a.season ?? 0) - (b.season ?? 0) || (a.episode ?? 0) - (b.episode ?? 0));
}

export interface UploadItem {
  file: File;
  season: number | null;
  episode: number | null;
  release: string;
  translator: string;
}

export const MAX_FILE_BYTES = 900 * 1024; // Firestore document limit is 1 MiB

/** Uploads subtitle files. Each file (each TV episode) becomes its own document. */
export async function uploadSubtitles(slug: string, items: UploadItem[]): Promise<void> {
  const db = getDb();

  // A file name may exist only once per film / per episode.
  const keyOf = (name: string, season: number | null, episode: number | null) =>
    `${name.trim().toLowerCase()}|${season ?? ""}|${episode ?? ""}`;
  const taken = new Set((await listSubtitles(slug)).map((s) => keyOf(s.fileName, s.season ?? null, s.episode ?? null)));
  const dups: string[] = [];
  for (const item of items) {
    const k = keyOf(item.file.name, item.season, item.episode);
    if (taken.has(k)) dups.push(item.file.name);
    taken.add(k);
  }
  if (dups.length) throw new Error(`Already uploaded for this film/episode: ${dups.join(", ")}`);

  const CHUNK = 8; // keep each batch request comfortably small
  for (let i = 0; i < items.length; i += CHUNK) {
    const chunk = items.slice(i, i + CHUNK);
    const batch = writeBatch(db);
    const now = Date.now();
    for (const item of chunk) {
      const content = await item.file.text();
      const id = doc(collection(db, "subtitles")).id;
      batch.set(doc(db, "subtitles", id), clean({
        titleSlug: slug,
        season: item.season,
        episode: item.episode,
        release: item.release.trim(),
        fileName: item.file.name,
        translator: item.translator.trim() || undefined,
        size: item.file.size,
        downloads: 0,
        createdAt: now,
      }));
      batch.set(doc(db, "subtitleContents", id), { titleSlug: slug, content });
    }
    batch.update(doc(db, "titles", slug), { subtitleCount: increment(chunk.length), updatedAt: now });
    await batch.commit();
  }
  const now = Date.now();
  const episodes = episodeMap(await listSubtitles(slug));
  await updateSearchIndex((list) =>
    list.map((e) => (e.slug === slug ? clean({ ...e, updatedAt: now, episodes }) : e)),
  );
  await refreshSite(slug);
}

export async function deleteSubtitle(sub: Subtitle): Promise<void> {
  const db = getDb();
  const batch = writeBatch(db);
  batch.delete(doc(db, "subtitles", sub.id));
  batch.delete(doc(db, "subtitleContents", sub.id));
  batch.update(doc(db, "titles", sub.titleSlug), { subtitleCount: increment(-1) });
  await batch.commit();
  const episodes = episodeMap(await listSubtitles(sub.titleSlug));
  await updateSearchIndex((list) =>
    list.map((e) => (e.slug === sub.titleSlug ? clean({ ...e, episodes }) : e)),
  );
  await refreshSite(sub.titleSlug);
}

export async function deleteTitle(slug: string): Promise<void> {
  const db = getDb();
  const subs = await listSubtitles(slug);
  for (const s of subs) {
    const batch = writeBatch(db);
    batch.delete(doc(db, "subtitles", s.id));
    batch.delete(doc(db, "subtitleContents", s.id));
    await batch.commit();
  }
  await deleteDoc(doc(db, "titles", slug));
  await updateSearchIndex((items) => items.filter((i) => i.slug !== slug));
  await refreshSite(slug);
}

// ---- Contact form messages (server API: /api/admin/contact-messages) ----

export interface ContactMessageItem {
  id: string;
  topic: "copyright" | "request" | "fix" | "sponsor" | "other";
  name: string;
  email: string;
  page: string;
  message: string;
  createdAt: number;
}

async function contactApi(method: "GET" | "DELETE", body?: unknown) {
  const token = await getAuth().currentUser?.getIdToken();
  if (!token) throw new Error("Not signed in");
  const res = await fetch("/api/admin/contact-messages", {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data;
}

export async function listContactMessages(): Promise<ContactMessageItem[]> {
  return (await contactApi("GET")).items ?? [];
}

export async function deleteContactMessages(ids: string[]): Promise<void> {
  await contactApi("DELETE", { ids });
}
