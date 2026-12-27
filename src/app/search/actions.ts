"use server";

import { headers } from "next/headers";
import { logMissedSearch } from "@/lib/server/missedSearches";
import { clientIp, rateLimit } from "@/lib/server/rateLimit";

/** Sends a visitor's subtitle request (the last button on a search with no results) to the request list. */
export async function requestSubtitle(query: string): Promise<{ ok: boolean }> {
  const h = await headers();
  if (typeof query !== "string") return { ok: false };
  if (!rateLimit("subtitle-request", clientIp({ headers: h }), 10, 10 * 60_000).ok) return { ok: false };
  return { ok: await logMissedSearch(query, h.get("user-agent") ?? "") };
}
