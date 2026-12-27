// Titles people want that the site doesn't have yet: requests sent from a search with no results
// (src/app/search/actions.ts), and videos opened in the web player that match nothing.
// Stored in Firestore `missedSearches/{id}` (server only; rules deny every browser read/write).
// scripts/search-first.mjs turns them into C:\Users\PC\Documents\subtitle\searchfirst.txt for the scan.
import { createHash } from "node:crypto";
import { adminDb, FieldValue } from "./admin";
import { isBot } from "../bots";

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


/** True when a search text looks like a real title request (the ones logMissedSearch keeps). */
export function isRequestableSearch(raw: string): boolean {
  const text = raw.trim().replace(/\s+/g, " ");
  if (text.length < 2 || text.length > 60) return false;
  if (/https?:|www\.|\.(com|net|org|lk)\b|[<>{}]/i.test(text)) return false;
  const normalized = normalizeSearch(text);
  return normalized.length >= 2 && /\p{L}/u.test(normalized);
}

/** Saves (or counts again) a wanted title. Returns whether it was saved; never throws. */
export async function logMissedSearch(raw: string, userAgent: string): Promise<boolean> {
  try {
    if (!process.env.FIREBASE_SERVICE_ACCOUNT_KEY) return false;
    if (isBot(userAgent)) return false;
    if (!isRequestableSearch(raw)) return false;
    const text = raw.trim().replace(/\s+/g, " ");
    const normalized = normalizeSearch(text);

    const now = Date.now();
    const ref = adminDb().collection("missedSearches").doc(missedSearchId(normalized));
    // One document per normalized text: the first search creates it, repeats bump count / lastAt.
    try {
      await ref.create({ text, normalized, count: 1, firstAt: now, lastAt: now });
    } catch (err) {
      if ((err as { code?: number }).code !== 6) throw err; // 6 = ALREADY_EXISTS
      await ref.update({ text, count: FieldValue.increment(1), lastAt: now });
    }
    return true;
  } catch (err) {
    console.error("[missed search]", err);
    return false;
  }
}
