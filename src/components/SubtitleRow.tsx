import Link from "next/link";
import DownloadButton from "@/components/DownloadButton";
import { episodeCode, formatBytes, formatCount, formatDate } from "@/lib/format";
import type { Subtitle } from "@/lib/types";

/** One downloadable subtitle file. For TV episodes the heading links to the episode page. */
export default function SubtitleRow({ sub, episodeHref, episodeName }: { sub: Subtitle; episodeHref?: string; episodeName?: string }) {
  const code = episodeCode(sub.season, sub.episode);
  const heading = (
    <>
      {code && <span className="mr-2 rounded bg-brand/15 px-1.5 py-0.5 text-xs font-bold text-brand">{code}</span>}
      {sub.episode != null ? `කථාංගය ${sub.episode}${episodeName ? ` · ${episodeName}` : ""}` : sub.release || "Sinhala Subtitle"}
    </>
  );
  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="font-medium text-white">
          {episodeHref ? (
            <Link href={episodeHref} className="hover:text-brand">
              {heading}
            </Link>
          ) : (
            heading
          )}
        </p>
        <p className="mt-1 truncate text-xs text-zinc-400" title={sub.fileName}>
          {sub.fileName}
        </p>
        <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-500">
          {sub.release && sub.episode != null && <span>Release: {sub.release}</span>}
          {sub.translator && <span>පරිවර්තනය: {sub.translator}</span>}
          <span>{formatBytes(sub.size)}</span>
          <span>බාගැනීම්: {formatCount(sub.downloads)}</span>
          <span>{formatDate(sub.createdAt)}</span>
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Link
          href={`/player?t=${sub.titleSlug}&s=${sub.id}`}
          rel="nofollow"
          className="whitespace-nowrap rounded-md border border-white/15 px-3 py-2 text-sm text-zinc-200 hover:border-brand hover:text-white"
        >
          ▶ ඔන්ලයින් බලන්න
        </Link>
        <DownloadButton id={sub.id} fileName={sub.fileName} />
      </div>
    </li>
  );
}
