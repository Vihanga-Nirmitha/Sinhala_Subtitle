// Server-only helpers for the admin API (/api/admin/*).
// Uses the Firebase Admin SDK, which bypasses Firestore security rules, so every
// route must call requireAdmin() first.
import { revalidatePath, revalidateTag } from "next/cache";
import { timingSafeEqual } from "node:crypto";
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { FieldValue, getFirestore, type Firestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

let app: App | undefined;

function loadServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_KEY?.trim();
  if (!raw) throw new HttpError(500, "FIREBASE_SERVICE_ACCOUNT_KEY is not set on the server");
  // Accept the JSON as-is, or base64-encoded (easier to paste into Vercel).
  try {
    return JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"));
  } catch {
    throw new HttpError(500, "FIREBASE_SERVICE_ACCOUNT_KEY is not valid JSON / base64 JSON");
  }
}

export function adminDb(): Firestore {
  if (!app) app = getApps()[0] ?? initializeApp({ credential: cert(loadServiceAccount()) });
  return getFirestore(app);
}

export { FieldValue };

/**
 * For the /admin page (signed in with Firebase Auth instead of the API key): checks the
 * `Authorization: Bearer <Firebase ID token>` header and that the user has an admins/{uid} document.
 */
export async function requireSignedInAdmin(req: Request): Promise<string> {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) throw new HttpError(401, "Unauthorized");
  const db = adminDb();
  let uid: string;
  try {
    uid = (await getAuth(app).verifyIdToken(token)).uid;
  } catch {
    throw new HttpError(401, "Unauthorized");
  }
  if (!(await db.doc(`admins/${uid}`).get()).exists) throw new HttpError(403, "Not an admin");
  return uid;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/**
 * Slugs come from the URL and are used in Firestore paths. Route params are URL-decoded, so
 * "a%2Fb" would arrive as "a/b" and point at a different document path; only allow real slugs.
 */
export function assertSlug(slug: string): string {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 100) throw new HttpError(400, "Invalid slug");
  return slug;
}

export const isValidSlug = (slug: string) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length <= 100;

/** Checks the `Authorization: Bearer <ADMIN_API_KEY>` header. */
export function requireAdmin(req: Request) {
  const expected = process.env.ADMIN_API_KEY ?? "";
  if (expected.length < 24) throw new HttpError(500, "ADMIN_API_KEY is missing or too short (min 24 chars)");
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError(401, "Unauthorized");
}

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

/** Wraps a route handler: turns HttpError / unexpected errors into JSON responses. */
export function handle<A extends unknown[]>(fn: (req: Request, ...args: A) => Promise<Response>) {
  return async (req: Request, ...args: A) => {
    try {
      return await fn(req, ...args);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      console.error("[admin api]", err);
      return json({ error: "Internal error" }, 500);
    }
  };
}

/** Cache tag of a title's subtitle list, and so of every page built from it (title + episode pages). */
export const titleTag = (slug: string) => `title:${slug}`;

/** Something about a title changed: rebuild its page and its episode pages on their next visit. */
export function revalidateTitle(slug: string) {
  revalidateTag(titleTag(slug));
  revalidatePath(`/subtitle/${slug}`); // also when the page was a cached "not found" (no tag)
}

/** Adds/updates a title in meta/searchIndex (used by search and the sitemap). Keeps its episode list. */
export async function upsertSearchEntry(entry: Record<string, unknown> & { slug: string }) {
  const db = adminDb();
  const ref = db.doc("meta/searchIndex");
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const all = (snap.data()?.items ?? []) as { slug: string; episodes?: Record<string, number> }[];
    const old = all.find((i) => i.slug === entry.slug);
    const items = all.filter((i) => i.slug !== entry.slug);
    tx.set(ref, { items: [old?.episodes ? { episodes: old.episodes, ...entry } : entry, ...items] });
  });
}

/** A subtitle was added: bump updatedAt and, for a TV episode ("s01e03"), record it for the sitemap. */
export async function touchSearchEntry(slug: string, updatedAt: number, episode?: string | null) {
  const db = adminDb();
  const ref = db.doc("meta/searchIndex");
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const items = ((snap.data()?.items ?? []) as { slug: string; episodes?: Record<string, number> }[]).map((i) =>
      i.slug === slug
        ? { ...i, updatedAt, ...(episode ? { episodes: { ...i.episodes, [episode]: updatedAt } } : {}) }
        : i,
    );
    tx.set(ref, { items });
  });
}

/**
 * Titles removed after a copyright notice live in takedowns/{slug} (with their IMDb id), so the
 * scripts can't add them back under the same slug or a new one. Throws 410 Gone for those.
 */
export async function assertNotTakenDown(slug: string, imdbId?: string) {
  const db = adminDb();
  if ((await db.doc(`takedowns/${slug}`).get()).exists) {
    throw new HttpError(410, `"${slug}" was taken down after a copyright notice and can't be added again`);
  }
  if (imdbId && !(await db.collection("takedowns").where("imdbId", "==", imdbId).limit(1).get()).empty) {
    throw new HttpError(410, `${imdbId} was taken down after a copyright notice and can't be added again`);
  }
}
