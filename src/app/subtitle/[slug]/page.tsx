import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import AgeGate from "@/components/AgeGate";
import SubtitleRow from "@/components/SubtitleRow";
import JsonLd from "@/components/JsonLd";
import Poster from "@/components/Poster";
import { getCategory, kindLabel, typeCategory } from "@/lib/categories";
import { getSubtitles, getTitle } from "@/lib/data";
import { episodeSlug, formatDate, pad2 } from "@/lib/format";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import type { Subtitle, Title } from "@/lib/types";
import { isoDuration, siDate, titleSummary, versionKinds } from "@/lib/title-text";
import HowToUse from "@/components/HowToUse";

// No timed refresh: rebuilt only when an upload or admin edit changes this page (revalidatePath),
// so visitors see new uploads on their next page load without repeated Firestore reads.
export const revalidate = false;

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
  const kind = kindLabel(t);
  // Matches how people search: "<name> <language> movie sinhala sub".
  const title = `${name} ${kind} Sinhala Sub | Sinhala Subtitles${t.titleSi ? ` ${t.titleSi}` : ""} සිංහල උපසිරැසි`;
  const description = `${name} ${kind.toLowerCase()} Sinhala sub (Sinhala subtitles) free download.${t.titleSi ? ` ${t.titleSi}` : ""} සිංහල උපසිරැසි නොමිලේ බාගත කරන්න. ${t.description}`.slice(0, 160);
  return {
    title: { absolute: title },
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
            {list.map((s) => {
              const ep = episodeSlug(s.season, s.episode);
              return (
                <SubtitleRow
                  key={s.id}
                  sub={s}
                  episodeHref={ep ? `/subtitle/${title.slug}/${ep}` : undefined}
                  episodeName={ep ? title.episodeInfo?.[ep]?.n : undefined}
                />
              );
            })}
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
  const kinds = versionKinds(subs);
  const episodeCount = new Set(subs.filter((s) => s.episode != null).map((s) => `${s.season}-${s.episode}`)).size;
  const lastUpload = subs.reduce((m, s) => Math.max(m, s.createdAt), 0);
  const details: [string, string][] = [
    ...(title.director?.length ? [["අධ්‍යක්ෂණය", title.director.join(", ")] as [string, string]] : []),
    ...(title.cast?.length ? [["රංගනය", title.cast.join(", ")] as [string, string]] : []),
    ...(title.released ? [[title.type === "tv" ? "මුල් විකාශය" : "නිකුත් දිනය", siDate(title.released)] as [string, string]] : []),
    ...(title.runtime ? [["ධාවන කාලය", title.runtime] as [string, string]] : []),
    ["උපසිරැසි", subs.length ? (title.type === "tv" ? `කථාංග ${episodeCount} · ගොනු ${subs.length}` : `ගොනු ${subs.length}`) : "ඉක්මනින්"],
    ...(kinds.length ? [["ගැලපෙන පිටපත්", kinds.join(", ")] as [string, string]] : []),
    ...(lastUpload ? [["අවසන් යාවත්කාලීනය", formatDate(lastUpload)] as [string, string]] : []),
  ];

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
            <span className="mt-1 block text-lg font-semibold text-brand">{kindLabel(title)} Sinhala Sub · Sinhala Subtitles Download · සිංහල උපසිරැසි</span>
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

          <dl className="mt-5 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
            {details.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-zinc-400">{k}</dt>
                <dd className="text-zinc-100">{v}</dd>
              </div>
            ))}
          </dl>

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

          <section className="mt-8" aria-labelledby="about-heading">
            <h2 id="about-heading" className="mb-2 text-lg font-bold text-white">{name} Sinhala Sub ගැන</h2>
            <p className="leading-8 text-zinc-300">{titleSummary(title, subs, name)}</p>
          </section>

          {subs.length > 0 && <HowToUse name={name} />}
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
          ...(title.director?.length ? { director: title.director.map((n) => ({ "@type": "Person", name: n })) } : {}),
          ...(title.cast?.length ? { actor: title.cast.map((n) => ({ "@type": "Person", name: n })) } : {}),
          ...(title.released ? { datePublished: title.released } : {}),
          ...(title.type !== "tv" && isoDuration(title.runtime) ? { duration: isoDuration(title.runtime) } : {}),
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
