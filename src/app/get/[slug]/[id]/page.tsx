import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import AgeGate from "@/components/AgeGate";
import Poster from "@/components/Poster";
import SponsorSlot from "@/components/SponsorSlot";
import UnlockDownload from "@/components/UnlockDownload";
import { getSubtitles, getTitle } from "@/lib/data";
import { episodeCode, episodeSlug, formatBytes } from "@/lib/format";
import { isValidSlug } from "@/lib/server/admin";

// The download page: ad steps, then the file (/download/<id>). Built on first visit and rebuilt with
// the title's other pages: the cached subtitle list carries the title's tag (revalidateTitle).
export const revalidate = false;

export const metadata: Metadata = {
  title: "උපසිරැසිය බාගත කරන්න / Download",
  robots: { index: false },
};

type Props = { params: Promise<{ slug: string; id: string }> };

export async function generateStaticParams() {
  return [];
}

export default async function DownloadPage({ params }: Props) {
  const { slug, id } = await params;
  if (!isValidSlug(slug)) notFound();
  const [title, subs] = await Promise.all([getTitle(slug), getSubtitles(slug)]);
  const sub = subs.find((s) => s.id === id);
  if (!title || !sub) notFound();

  const code = episodeCode(sub.season, sub.episode);
  const episode = episodeSlug(sub.season, sub.episode);
  const back = `/subtitle/${title.slug}${episode ? `/${episode}` : ""}`;

  const content = (
    <div className="mx-auto mt-8 max-w-xl">
      <div className="rounded-xl border border-white/5 bg-zinc-900 p-5">
        <div className="mb-5 flex gap-4">
          <Poster src={title.poster} alt="" eager className="h-28 w-20 shrink-0 rounded-md" />
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-white">
              {title.title}
              {title.year ? ` (${title.year})` : ""} {code}
            </h1>
            <p className="mt-1 text-sm text-brand">සිංහල උපසිරැසි</p>
            <p className="mt-1 break-all text-xs text-zinc-400">
              {sub.fileName} · {formatBytes(sub.size)}
            </p>
          </div>
        </div>
        <UnlockDownload id={sub.id} fileName={sub.fileName} />
      </div>
      <SponsorSlot spot="download" className="mt-6" />
      <p className="mt-6 text-center text-sm">
        <Link prefetch={false} href={back} className="text-zinc-400 hover:text-brand">← ආපසු {title.title} {code}</Link>
      </p>
    </div>
  );

  return title.adult ? <AgeGate>{content}</AgeGate> : content;
}
