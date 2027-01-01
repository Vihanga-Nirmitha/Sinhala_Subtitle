// Passes for /download/[id] (see lib/server/downloadPass.ts).
//
//   POST { id }                  -> { start }  when the download page opens
//   POST { id, start }           -> { pass }   after the ad steps
//   POST { id, player: true }    -> { pass }   the online player, no steps
import { isBot } from "@/lib/bots";
import { checkPass, issuePass, isSubtitleId } from "@/lib/server/downloadPass";
import { clientIp, rateLimit } from "@/lib/server/rateLimit";

export const dynamic = "force-dynamic";

const reply = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });

export async function POST(req: Request) {
  if (isBot(req.headers.get("user-agent"))) return reply({ error: "Not for bots" }, 403);
  const body = (await req.json().catch(() => null)) as { id?: unknown; start?: unknown; player?: unknown } | null;
  const id = body?.id;
  if (!body || !isSubtitleId(id)) return reply({ error: "Invalid id" }, 400);

  // The player skips the steps, so it gets fewer passes.
  const limited = body.player
    ? rateLimit("pass-player", clientIp(req), 15, 5 * 60_000)
    : rateLimit("pass", clientIp(req), 100, 5 * 60_000);
  if (!limited.ok) return reply({ error: "Too many requests" }, 429, { "Retry-After": String(limited.retryAfterSeconds) });

  if (body.player) return reply({ pass: issuePass("file", id) });
  if (body.start === undefined) return reply({ start: issuePass("start", id) });
  if (!checkPass("start", id, body.start)) return reply({ error: "Start again" }, 403);
  return reply({ pass: issuePass("file", id) });
}
