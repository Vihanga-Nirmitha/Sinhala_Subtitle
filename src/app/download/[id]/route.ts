import { isBot } from "@/lib/bots";
import { getSubtitleFileForDownload } from "@/lib/data";
import { clientIp, rateLimit } from "@/lib/server/rateLimit";

export const dynamic = "force-dynamic";

const CONTENT_TYPES: Record<string, string> = {
  srt: "application/x-subrip",
  vtt: "text/vtt",
  ass: "text/x-ssa",
  ssa: "text/x-ssa",
};

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  // Bots (robots.txt already asks them to stay out) cost 2 reads + 1 write per hit and inflate the
  // download counts: refuse them before touching Firestore.
  if (isBot(req.headers.get("user-agent"))) {
    return new Response("Downloads are for people, not bots.", { status: 403, headers: { "X-Robots-Tag": "noindex" } });
  }
  // At most 30 downloads per IP every 5 minutes: enough for a whole TV season, too few for a script
  // copying the library. Checked before Firestore, so blocked requests cost nothing.
  const limited = rateLimit("download", clientIp(req), 30, 5 * 60_000);
  if (!limited.ok) {
    return new Response("Too many downloads. Please wait a few minutes and try again. / කරුණාකර විනාඩි කිහිපයකින් නැවත උත්සාහ කරන්න.", {
      status: 429,
      headers: {
        "Retry-After": String(limited.retryAfterSeconds),
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex",
      },
    });
  }
  const { id } = await params;
  // Firestore ids: 20-char auto ids or 32-hex ids from the admin API. Rejects "a/b" style paths.
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return new Response("Subtitle not found", { status: 404 });
  const file = await getSubtitleFileForDownload(id);
  if (!file) return new Response("Subtitle not found", { status: 404 });

  const name = file.meta.fileName.replace(/[\r\n"\\/]/g, "_");
  const ext = name.split(".").pop()?.toLowerCase() ?? "srt";
  // A UTF-8 BOM helps media players on Windows display Sinhala text correctly.
  const body = file.content.startsWith("﻿") ? file.content : `﻿${file.content}`;
  const asciiName = name.replace(/[^\x20-\x7e]/g, "_");

  return new Response(body, {
    headers: {
      "Content-Type": `${CONTENT_TYPES[ext] ?? "text/plain"}; charset=utf-8`,
      "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
