import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import AgeGate from "@/components/AgeGate";
import JsonLd from "@/components/JsonLd";
import Poster from "@/components/Poster";
import { getCategory, typeCategory } from "@/lib/categories";
import { getSubtitles, getTitle } from "@/lib/data";
import { episodeCode, formatBytes, formatCount, formatDate, pad2 } from "@/lib/format";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import type { Subtitle, Title } from "@/lib/types";

export const revalidate = 600;

type Props = { params: Promise<{ slug: string }> };

// Pages are generated on first visit and then cached (ISR) - keeps Firestore reads low.
export async function generateStaticParams() {
  return [];
}

function displayName(t: Title) {
  return `${t.title}${t.year ? ` (${t.year})` : ""}`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const t = await getTitle(slug);
  if (!t) return { title: "Not found", robots: { index: false } };
  const name = displayName(t);
  const title = `${name} Sinhala Subtitles | සිංහල උපසිරැසි`;
  const description = `${name} ${t.type === "tv" ? "TV series" : "movie"} සඳහා සිංහල උපසිරැසි නොමිලේ බාගත කරන්න. ${t.description}`.slice(0, 160);
  return {
    title,
    description,
    alternates: { canonical: `/subtitle/${t.slug}` },
    openGraph: {
      title,
      description,
      type: t.type === "tv" ? "video.tv_show" : "video.movie",
      url: `/subtitle/${t.slug}`,
      images: t.poster ? [{ url: t.poster }] : undefined,
    },
    robots: t.adult ? { index: false } : undefined,
  };
}

function DownloadButton({ sub }: { sub: Subtitle }) {
  return (
    <a
      href={`/download/${sub.id}`}
      rel="nofollow"
      className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-brand px-3 py-1.5 text-sm font-semibold text-black hover:bg-amber-300"
    >
      ⬇ බාගත කරන්න
    </a>
  );
}

function SubtitleRow({ sub }: { sub: Subtitle }) {
  const code = episodeCode(sub.season, sub.episode);
  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="font-medium text-white">
          {code && <span className="mr-2 rounded bg-brand/15 px-1.5 py-0.5 text-xs font-bold text-brand">{code}</span>}
          {sub.episode != null ? `කථාංගය ${sub.episode}` : sub.release || "Sinhala Subtitle"}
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
      <DownloadButton sub={sub} />
    </li>
  );
}

function SubtitleList({ title, subs }: { title: Title; subs: Subtitle[] }) {
  if (!subs.length) {
    return (
      <p className="rounded-lg border border-white/5 bg-zinc-900 p-6 text-center text-zinc-400">
        තවම උපසිරැසි එක් කර නැත. ඉක්මනින් බලාපොරොත්තු වන්න!
      </p>
    );
  }
  if (title.type !== "tv") {
    return (
      <ul className="divide-y divide-white/5 rounded-lg border border-white/5 bg-zinc-900">
        {subs.map((s) => (
          <SubtitleRow key={s.id} sub={s} />
        ))}
      </ul>
    );
  }
  const seasons = new Map<number, Subtitle[]>();
  for (const s of subs) {
    const k = s.season ?? 0;
    seasons.set(k, [...(seasons.get(k) ?? []), s]);
  }
  return (
    <div className="space-y-3">
      {[...seasons.entries()].map(([season, list], i) => (
        <details key={season} open={i === seasons.size - 1} className="group rounded-lg border border-white/5 bg-zinc-900">
          <summary className="flex cursor-pointer items-center justify-between px-4 py-3 font-semibold text-white">
            <span>{season ? `Season ${pad2(season)}` : "Other"}</span>
            <span className="text-xs font-normal text-zinc-400">
              කථාංග {list.length} <span className="ml-1 inline-block transition group-open:rotate-180">▾</span>
            </span>
          </summary>
          <ul className="divide-y divide-white/5 border-t border-white/5">
            {list.map((s) => (
              <SubtitleRow key={s.id} sub={s} />
            ))}
          </ul>
        </details>
      ))}
    </div>
  );
}

export default async function TitlePage({ params }: Props) {
  const { slug } = await params;
  const title = await getTitle(slug);
  if (!title) notFound();
  const subs = await getSubtitles(slug);
  const name = displayName(title);
  const lang = getCategory(title.language);
  const typeCat = getCategory(typeCategory(title.type))!;

  const content = (
    <article>
      {title.backdrop && (
        <div
          aria-hidden
          className="absolute inset-x-0 top-0 -z-10 h-96 bg-cover bg-center opacity-20 [mask-image:linear-gradient(to_bottom,black,transparent)]"
          style={{ backgroundImage: `url(${JSON.stringify(title.backdrop)})` }}
        />
      )}

      <nav aria-label="Breadcrumb" className="mt-6 text-xs text-zinc-400">
        <Link href="/" className="hover:text-brand">මුල් පිටුව</Link> /{" "}
        <Link href={`/category/${typeCat.slug}`} className="hover:text-brand">{typeCat.label}</Link> /{" "}
        <span className="text-zinc-300">{title.title}</span>
      </nav>

      <div className="mt-4 grid gap-6 md:grid-cols-[260px_1fr] md:gap-10">
        <div className="mx-auto w-48 md:w-full">
          <Poster src={title.poster} alt={`${name} poster`} eager className="aspect-[2/3] w-full rounded-xl shadow-2xl ring-1 ring-white/10" />
        </div>

        <div>
          <h1 className="text-3xl font-extrabold text-white sm:text-4xl">
            {name}
            <span className="mt-1 block text-lg font-semibold text-brand">සිංහල උපසිරැසි</span>
          </h1>
          {title.titleSi && <p className="mt-1 text-zinc-300">{title.titleSi}</p>}

          <ul className="mt-4 flex flex-wrap gap-2 text-xs">
            <li className="rounded-full bg-white/5 px-3 py-1 text-zinc-200">{title.type === "tv" ? "TV Series" : "Movie"}</li>
            {lang && (
              <li>
                <Link href={`/category/${lang.slug}`} className="block rounded-full bg-white/5 px-3 py-1 text-zinc-200 hover:bg-brand hover:text-black">
                  {lang.label}
                </Link>
              </li>
            )}
            {title.genres.map((g) => (
              <li key={g} className="rounded-full bg-white/5 px-3 py-1 text-zinc-300">{g}</li>
            ))}
            {title.imdbRating ? <li className="rounded-full bg-yellow-400/15 px-3 py-1 text-yellow-300">IMDb ★ {title.imdbRating}</li> : null}
            {title.runtime && <li className="rounded-full bg-white/5 px-3 py-1 text-zinc-300">{title.runtime}</li>}
            {title.adult && <li className="rounded-full bg-red-600 px-3 py-1 font-bold text-white">18+</li>}
          </ul>

          <section className="mt-6">
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-zinc-400">කතාව</h2>
            <p className="whitespace-pre-line leading-8 text-zinc-200">{title.description || "විස්තරයක් නැත."}</p>
          </section>

          <section className="mt-8" aria-labelledby="subs-heading">
            <h2 id="subs-heading" className="mb-3 text-xl font-bold text-white">
              සිංහල උපසිරැසි ගොනු <span className="text-sm font-normal text-zinc-400">({subs.length})</span>
            </h2>
            <SubtitleList title={title} subs={subs} />
            <p className="mt-3 text-xs text-zinc-500">
              උපසිරැසි නොගැලපේ නම්, ඔබේ වීඩියෝවේ release නමට ගැලපෙන ගොනුව තෝරන්න.
            </p>
          </section>
        </div>
      </div>
    </article>
  );

  return (
    <div className="relative">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": title.type === "tv" ? "TVSeries" : "Movie",
          name: title.title,
          ...(title.year ? { dateCreated: String(title.year) } : {}),
          ...(title.poster ? { image: title.poster.startsWith("/") ? `${SITE_URL}${title.poster}` : title.poster } : {}),
          description: title.description,
          inLanguage: title.language,
          genre: title.genres,
          url: `${SITE_URL}/subtitle/${title.slug}`,
          ...(title.imdbId ? { sameAs: `https://www.imdb.com/title/${title.imdbId}/` } : {}),
          publisher: { "@type": "Organization", name: SITE_NAME },
        }}
      />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
            { "@type": "ListItem", position: 2, name: typeCat.label, item: `${SITE_URL}/category/${typeCat.slug}` },
            { "@type": "ListItem", position: 3, name: title.title, item: `${SITE_URL}/subtitle/${title.slug}` },
          ],
        }}
      />
      {title.adult ? <AgeGate>{content}</AgeGate> : content}
    </div>
  );
}
