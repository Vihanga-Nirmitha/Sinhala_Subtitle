// Passes for /download/[id]: short-lived signed tokens, so a file's address alone doesn't work.
//
//   start: given when the download page opens; proves when the visitor arrived.
//   file:  given in exchange for a start at least MIN_WAIT_MS old (after the ad steps), or straight
//          away to the online player. /download/[id] needs one.
//
// A token only says "this site issued it for this file at this time": the server can't see whether an
// ad was opened. Nothing is stored, so issuing and checking cost no database reads.
import { createHmac, timingSafeEqual } from "node:crypto";

type Kind = "start" | "file";

/** One ad step takes 5 s; a second less, because the two requests don't take equally long to arrive. */
const MIN_WAIT_MS = 4_000;
const MAX_AGE_MS: Record<Kind, number> = { start: 6 * 3600_000, file: 30 * 60_000 };

/** A key for one purpose, derived from ADMIN_API_KEY so there is no extra secret to set up. */
export function derivedKey(purpose: string): Buffer {
  const secret = process.env.ADMIN_API_KEY?.trim();
  if (!secret && process.env.FIREBASE_SERVICE_ACCOUNT_KEY?.trim()) throw new Error("ADMIN_API_KEY is not set on the server");
  return createHmac("sha256", secret || "demo-mode").update(purpose).digest();
}

const sign = (kind: Kind, id: string, time: string) =>
  createHmac("sha256", derivedKey("download-pass")).update(`${kind}:${id}:${time}`).digest("base64url");

export function issuePass(kind: Kind, id: string): string {
  const time = Date.now().toString(36);
  return `${time}.${sign(kind, id, time)}`;
}

export function checkPass(kind: Kind, id: string, token: unknown): boolean {
  if (typeof token !== "string" || token.length > 100) return false;
  const [time, signature, extra] = token.split(".");
  if (!time || !signature || extra !== undefined) return false;
  const given = Buffer.from(signature);
  const expected = Buffer.from(sign(kind, id, time));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
  const age = Date.now() - parseInt(time, 36);
  return age <= MAX_AGE_MS[kind] && (kind !== "start" || age >= MIN_WAIT_MS);
}

/** Firestore ids: 20-char auto ids or 32-hex ids from the admin API. Rejects "a/b" style paths. */
export const isSubtitleId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(id);
