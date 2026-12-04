// Public download statistics.
//
//   GET /api/stats/downloads -> { totalDownloads, subtitles, updatedAt }
//
// totalDownloads is the sum of every subtitle's download counter (bumped by /download/[id]).
// Cached for 5 minutes, so it is cheap to call from a page or a widget.
import { getDownloadTotals } from "@/lib/data";

export const revalidate = 300;

export async function GET() {
  const totals = await getDownloadTotals();
  if (!totals) {
    return Response.json({ error: "Download totals are not available right now" }, { status: 503 });
  }
  return Response.json(
    { ...totals, updatedAt: new Date().toISOString() },
    { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } },
  );
}
