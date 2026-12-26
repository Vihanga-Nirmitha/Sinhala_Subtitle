import Link from "next/link";
import WatchOnlineButton from "@/components/WatchOnlineButton";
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
        <p className="font-medium text-white [overflow-wrap:anywhere]">
          {episodeHref ? (
            <Link prefetch={false} href={episodeHref} className="hover:text-brand">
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
        <WatchOnlineButton href={`/player?t=${sub.titleSlug}&s=${sub.id}`} />
        <Link
          href={`/get/${sub.titleSlug}/${sub.id}`}
          prefetch={false}
          rel="nofollow"
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-brand px-5 py-2.5 text-base font-bold text-black shadow-lg shadow-brand/30 ring-2 ring-brand/40 ring-offset-2 ring-offset-zinc-900 transition hover:scale-[1.03] hover:bg-amber-300 hover:shadow-brand/50 sm:min-w-44"
        >
          <svg aria-hidden className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 4v11" />
            <path d="m6.5 10 5.5 5.5 5.5-5.5" />
            <path d="M5 20h14" />
          </svg>
          බාගත කරන්න
        </Link>
      </div>
    </li>
  );
}
