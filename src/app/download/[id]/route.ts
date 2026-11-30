import { getSubtitleFileForDownload } from "@/lib/data";

export const dynamic = "force-dynamic";

const CONTENT_TYPES: Record<string, string> = {
  srt: "application/x-subrip",
  vtt: "text/vtt",
  ass: "text/x-ssa",
  ssa: "text/x-ssa",
};

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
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
    },
  });
}
