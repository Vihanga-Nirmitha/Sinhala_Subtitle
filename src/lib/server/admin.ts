// Server-only helpers for the admin API (/api/admin/*).
// Uses the Firebase Admin SDK, which bypasses Firestore security rules, so every
// route must call requireAdmin() first.
import { timingSafeEqual } from "node:crypto";
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { FieldValue, getFirestore, type Firestore } from "firebase-admin/firestore";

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

/** Adds/updates a title in meta/searchIndex (used by search and the sitemap). */
export async function upsertSearchEntry(entry: Record<string, unknown> & { slug: string }) {
  const db = adminDb();
  const ref = db.doc("meta/searchIndex");
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const items = ((snap.data()?.items ?? []) as { slug: string }[]).filter((i) => i.slug !== entry.slug);
    tx.set(ref, { items: [entry, ...items] });
  });
}

export async function touchSearchEntry(slug: string, updatedAt: number) {
  const db = adminDb();
  const ref = db.doc("meta/searchIndex");
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const items = ((snap.data()?.items ?? []) as { slug: string }[]).map((i) =>
      i.slug === slug ? { ...i, updatedAt } : i,
    );
    tx.set(ref, { items });
  });
}
