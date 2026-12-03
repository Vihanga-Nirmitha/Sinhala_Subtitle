// Searches that found nothing: a list of titles people want that the site doesn't have yet.
// Stored in Firestore `missedSearches/{id}` (server only; rules deny every browser read/write).
// scripts/search-first.mjs turns them into C:\Users\PC\Documents\subtitle\searchfirst.txt for the scan.
import { createHash } from "node:crypto";
import { adminDb, FieldValue } from "./admin";

/** Lower-case, letters/digits/spaces only, single spaces. "Leo  (2023)!" -> "leo 2023". */
export function normalizeSearch(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export const missedSearchId = (normalized: string) => createHash("sha1").update(normalized).digest("hex").slice(0, 24);

const BOT = /bot|crawl|spider|slurp|preview|fetch|monitor|curl|wget|python|headless/i;

/** Saves (or counts again) a search that returned no results. Never throws. */
export async function logMissedSearch(raw: string, userAgent: string) {
  try {
    if (!process.env.FIREBASE_SERVICE_ACCOUNT_KEY) return;
    if (BOT.test(userAgent)) return;
    const text = raw.trim().replace(/\s+/g, " ");
    if (text.length < 2 || text.length > 60) return;
    if (/https?:|www\.|\.(com|net|org|lk)\b|[<>{}]/i.test(text)) return;
    const normalized = normalizeSearch(text);
    if (normalized.length < 2 || !/\p{L}/u.test(normalized)) return;

    const now = Date.now();
    const ref = adminDb().collection("missedSearches").doc(missedSearchId(normalized));
    // One document per normalized text: the first search creates it, repeats bump count / lastAt.
    try {
      await ref.create({ text, normalized, count: 1, firstAt: now, lastAt: now });
    } catch (err) {
      if ((err as { code?: number }).code !== 6) throw err; // 6 = ALREADY_EXISTS
      await ref.update({ text, count: FieldValue.increment(1), lastAt: now });
    }
  } catch (err) {
    console.error("[missed search]", err);
  }
}
