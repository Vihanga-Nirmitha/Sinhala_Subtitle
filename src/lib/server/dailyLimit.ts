// Daily download limit per visitor, counted in Firestore so it holds across all server instances
// (rateLimit.ts counts per instance). Costs 1 read per download and 1 write per new file.
import { createHmac } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/server/admin";
import { derivedKey } from "@/lib/server/downloadPass";

/** Different files per IP address per day. Phone networks put many people behind one address: don't set it too low. */
export const FILES_PER_DAY = 60;

const DAY_MS = 24 * 3600_000;
const SRI_LANKA_MS = 5.5 * 3600_000;

/** One home or phone gets a whole IPv6 /64 and can change address inside it freely, so count the /64. */
export function networkOf(ip: string): string {
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return mapped[1];
  if (!ip.includes(":")) return ip;
  const [head, tail] = ip.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":");
}

/**
 * Records file `id` for this visitor and says whether it is within today's limit. The same file again is
 * free (retries, download managers). The address is stored only as a keyed hash that changes every day;
 * `expireAt` is for the Firestore TTL policy (firestore.indexes.json), which deletes old documents.
 */
export async function countDailyDownload(ip: string, id: string): Promise<{ ok: true } | { ok: false; retryAfterSeconds: number }> {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT_KEY?.trim()) return { ok: true }; // demo mode
  const local = Date.now() + SRI_LANKA_MS;
  const day = new Date(local).toISOString().slice(0, 10);
  const midnight = (Math.floor(local / DAY_MS) + 1) * DAY_MS - SRI_LANKA_MS;
  try {
    const visitor = createHmac("sha256", derivedKey("download-limit")).update(`${day}:${networkOf(ip)}`).digest("hex").slice(0, 32);
    const db = adminDb();
    const ref = db.doc(`downloadLimits/${day}_${visitor}`);
    const ok = await db.runTransaction(async (tx) => {
      const files = ((await tx.get(ref)).data()?.files ?? []) as string[];
      if (files.includes(id)) return true;
      if (files.length >= FILES_PER_DAY) return false;
      tx.set(ref, { files: [...files, id], expireAt: Timestamp.fromMillis(midnight + DAY_MS) });
      return true;
    });
    return ok ? { ok } : { ok, retryAfterSeconds: Math.ceil((midnight - Date.now()) / 1000) };
  } catch (err) {
    // A problem with the counter must not stop people from downloading.
    console.error("[download limit] failed:", err);
    return { ok: true };
  }
}
