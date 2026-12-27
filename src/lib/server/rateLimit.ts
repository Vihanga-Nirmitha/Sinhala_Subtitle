// Small in-memory rate limiter (sliding window, per key such as an IP address).
//
// Each server instance keeps its own counts, so on Vercel a client spread across several instances
// can get a little more than `limit`. It still stops a single script hammering a route, at no cost:
// no database reads or writes. For a hard limit across all instances, also add a Vercel Firewall
// rate-limit rule for the same path.

type Hit = { times: number[] };

const buckets = new Map<string, Map<string, Hit>>();
const MAX_KEYS = 10_000; // memory guard: forget everyone when this many keys are tracked

export type RateLimitResult = { ok: true } | { ok: false; retryAfterSeconds: number };

/** Records one hit for `key` and says whether it is within `limit` hits per `windowMs`. */
export function rateLimit(name: string, key: string, limit: number, windowMs: number): RateLimitResult {
  let bucket = buckets.get(name);
  if (!bucket) buckets.set(name, (bucket = new Map()));
  if (bucket.size > MAX_KEYS) bucket.clear();

  const now = Date.now();
  const hit = bucket.get(key) ?? { times: [] };
  hit.times = hit.times.filter((t) => now - t < windowMs);
  if (hit.times.length >= limit) {
    bucket.set(key, hit);
    return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((hit.times[0] + windowMs - now) / 1000)) };
  }
  hit.times.push(now);
  bucket.set(key, hit);
  return { ok: true };
}

/** The visitor's IP address as Vercel reports it ("unknown" when running without a proxy). */
export function clientIp(req: Pick<Request, "headers">): string {
  return (
    req.headers.get("x-real-ip")?.trim() ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}
