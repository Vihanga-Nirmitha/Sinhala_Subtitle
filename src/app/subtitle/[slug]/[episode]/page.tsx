import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import SponsorSlot from "@/components/SponsorSlot";
import AgeGate from "@/components/AgeGate";
import JsonLd from "@/components/JsonLd";
import Poster from "@/components/Poster";
import SubtitleRow from "@/components/SubtitleRow";
import { getCategory, kindLabel, typeCategory } from "@/lib/categories";
import { getSubtitles, getTitle } from "@/lib/data";
import { episodeCode, episodeSlug, parseEpisodeSlug } from "@/lib/format";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import type { Subtitle, Title } from "@/lib/types";
import { filesSi, languageSi, siDate, versionKinds } from "@/lib/title-text";
import HowToUse from "@/components/HowToUse";

// No timed refresh: rebuilt only when an upload or admin edit changes this page (revalidatePath),
// so visitors see new uploads on their next page load without repeated Firestore reads.
export const revalidate = false;

type Props = { params: Promise<{ slug: string; episode: string }> };

// Generated on first visit and then cached (ISR), like the series page.
export async function generateStaticParams() {
  return [];
}

type Ep = { season: number; episode: number; slug: string; code: string };

/** The episodes of a series that have subtitles, in order. */
function episodesOf(subs: Subtitle[]): Ep[] {
  const seen = new Map<string, Ep>();
  for (const s of subs) {
    const slug = episodeSlug(s.season, s.episode);
    if (slug && !seen.has(slug)) seen.set(slug, { season: s.season!, episode: s.episode!, slug, code: episodeCode(s.season, s.episode) });
  }
  return [...seen.values()].sort((a, b) => a.season - b.season || a.episode - b.episode);
}

async function load(slug: string, episodeParam: string) {
  const want = parseEpisodeSlug(episodeParam);
  if (!want) return null;
  const title = await getTitle(slug);
  if (!title || title.type !== "tv") return null;
  const all = await getSubtitles(slug);
  const subs = all.filter((s) => s.season === want.season && s.episode === want.episode);
  if (!subs.length) return null;
  const episodes = episodesOf(all);
  const index = episodes.findIndex((e) => e.season === want.season && e.episode === want.episode);
  return { title, subs, episodes, index, ep: episodes[index] };
}

const showName = (t: Title) => `${t.title}${t.year ? ` (${t.year})` : ""}`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, episode } = await params;
  const data = await load(slug, episode);
  if (!data) return { title: "Not found", robots: { index: false } };
  const { title: t, ep } = data;
  const info = t.episodeInfo?.[ep.slug];
  const name = `${t.title} ${ep.code}${info?.n ? ` - ${info.n}` : ""}`;
  const pageTitle = `${name} Sinhala Sub | ${kindLabel(t)} Sinhala Subtitles${t.titleSi ? ` ${t.titleSi}` : ""} සිංහල උපසිරැසි`;
  const description = `${t.title} Season ${ep.season} Episode ${ep.episode} (${ep.code})${info?.n ? ` "${info.n}"` : ""} Sinhala sub / Sinhala subtitles free download. සිංහල උපසිරැසි නොමිලේ බාගත කරන්න. ${t.description}`.slice(0, 160);
  const url = `/subtitle/${t.slug}/${ep.slug}`;
  return {
    title: { absolute: pageTitle },
    description,
    alternates: { canonical: url },
    openGraph: { title: pageTitle, description, type: "video.episode", url, images: t.poster ? [{ url: t.poster }] : undefined },
    robots: t.adult ? { index: false } : undefined,
  };
}

export default async function EpisodePage({ params }: Props) {
  const { slug, episode } = await params;
  const data = await load(slug, episode);
  if (!data) notFound();
  const { title, subs, episodes, index, ep } = data;
  if (episode !== ep.slug) permanentRedirect(`/subtitle/${title.slug}/${ep.slug}`); // one URL per episode (s01e03)

  const prev = index > 0 ? episodes[index - 1] : null;
  const next = index < episodes.length - 1 ? episodes[index + 1] : null;
  const seasonEpisodes = episodes.filter((e) => e.season === ep.season);
  const typeCat = getCategory(typeCategory(title.type))!;
  const seriesUrl = `/subtitle/${title.slug}`;
  const pageUrl = `${seriesUrl}/${ep.slug}`;
  const info = title.episodeInfo?.[ep.slug];
  const nameOf = (e: Ep) => title.episodeInfo?.[e.slug]?.n;
  const kinds = versionKinds(subs);
  const lang = languageSi(title);
  const about = [
    `${title.title}${lang ? ` ${lang}` : ""} කතාමාලාවේ Season ${ep.season} හි ${ep.episode} වන කථාංගය${info?.n ? ` වන "${info.n}"` : ""}${info?.d ? ` ${siDate(info.d)} දින විකාශය විය` : " මෙයයි"}.`,
    `මෙම කථාංගය සඳහා සිංහල උපසිරැසි (Sinhala subtitles) ${filesSi(subs.length)} මෙහි ඇත${kinds.length ? `; ${subs.length === 1 ? "එය" : "ඒවා"} ${kinds.join(", ")} පිටපත් වලට ගැලපේ` : ""}.`,
    `Season ${ep.season} හි කථාංග ${seasonEpisodes.length}ක් සඳහාම සිංහල උපසිරැසි මෙම වෙබ් අඩවියේ නොමිලේ ලබා ගත හැක.`,
    prev ? `පෙර කථාංගය ${prev.code}${nameOf(prev) ? ` (${nameOf(prev)})` : ""}${next ? `, ඊළඟ කථාංගය ${next.code}${nameOf(next) ? ` (${nameOf(next)})` : ""}` : ""}.` : next ? `ඊළඟ කථාංගය ${next.code}${nameOf(next) ? ` (${nameOf(next)})` : ""}.` : "",
  ].filter(Boolean).join(" ");

  const content = (
    <article>
      <nav aria-label="Breadcrumb" className="mt-6 text-xs text-zinc-400">
        <Link prefetch={false} href="/" className="hover:text-brand">මුල් පිටුව</Link> /{" "}
        <Link prefetch={false} href={`/category/${typeCat.slug}`} className="hover:text-brand">{typeCat.label}</Link> /{" "}
        <Link prefetch={false} href={seriesUrl} className="hover:text-brand">{title.title}</Link> /{" "}
        <span className="text-zinc-300">{ep.code}</span>
      </nav>

      <div className="mt-4 grid gap-6 md:grid-cols-[200px_1fr] md:gap-10 lg:grid-cols-[300px_1fr]">
        <div className="mx-auto w-40 md:w-full">
          <Poster src={title.poster} alt={`${showName(title)} poster`} eager className="aspect-[2/3] w-full rounded-xl shadow-2xl ring-1 ring-white/10" />
          {/* Sponsor in the empty column under the poster; on smaller screens it goes under the subtitle list. */}
          <div className="sticky top-28 mt-6 hidden lg:block">
            <SponsorSlot spot="title" />
          </div>
        </div>

        <div className="min-w-0">
          <h1 className="text-3xl font-extrabold text-white sm:text-4xl">
            {title.title} {ep.code}
            <span className="mt-1 block text-lg font-semibold text-brand">
              Sinhala Sub · Sinhala Subtitles · සිංහල උපසිරැසි - Season {ep.season} Episode {ep.episode} (කථාංගය {ep.episode})
            </span>
            {info?.n && <span className="mt-1 block text-base font-medium text-zinc-300">“{info.n}”</span>}
          </h1>
          <p className="mt-2 text-sm text-zinc-400">
            <Link prefetch={false} href={seriesUrl} className="text-brand hover:underline">{showName(title)}</Link> කතාමාලාවේ සියලුම කථාංග සඳහා සිංහල උපසිරැසි
          </p>

          <section className="mt-6" aria-labelledby="subs-heading">
            <h2 id="subs-heading" className="mb-3 text-xl font-bold text-white">
              {ep.code} සිංහල උපසිරැසි ගොනු <span className="text-sm font-normal text-zinc-400">({subs.length})</span>
            </h2>
            <ul className="divide-y divide-white/5 rounded-lg border border-white/5 bg-zinc-900">
              {subs.map((s) => (
                <SubtitleRow key={s.id} sub={s} />
              ))}
            </ul>
            <p className="mt-3 text-xs text-zinc-500">
              උපසිරැසි නොගැලපේ නම්, ඔබේ වීඩියෝවේ release නමට ගැලපෙන ගොනුව තෝරන්න.
            </p>
          </section>

          <SponsorSlot spot="title" className="mt-8 lg:hidden" />

          <section className="mt-6" aria-labelledby="about-heading">
            <h2 id="about-heading" className="mb-2 text-lg font-bold text-white">{title.title} {ep.code} Sinhala Sub ගැන</h2>
            <p className="leading-8 text-zinc-300">{about}</p>
            {info?.d && <p className="mt-1 text-sm text-zinc-400">විකාශය වූ දිනය: {siDate(info.d)}</p>}
          </section>

          <nav aria-label="Episodes" className="mt-6 flex flex-wrap gap-3 text-sm">
            {prev && (
              <Link prefetch={false} href={`${seriesUrl}/${prev.slug}`} className="rounded-md border border-white/10 px-3 py-1.5 text-zinc-200 hover:border-brand hover:text-brand">
                ← {prev.code}{nameOf(prev) ? ` · ${nameOf(prev)}` : ""}
              </Link>
            )}
            <Link prefetch={false} href={seriesUrl} className="rounded-md border border-white/10 px-3 py-1.5 text-zinc-200 hover:border-brand hover:text-brand">
              සියලුම කථාංග
            </Link>
            {next && (
              <Link prefetch={false} href={`${seriesUrl}/${next.slug}`} className="rounded-md border border-white/10 px-3 py-1.5 text-zinc-200 hover:border-brand hover:text-brand">
                {next.code}{nameOf(next) ? ` · ${nameOf(next)}` : ""} →
              </Link>
            )}
          </nav>

          {title.description && (
            <section className="mt-8">
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-zinc-400">කතාව</h2>
              <p className="whitespace-pre-line leading-8 text-zinc-200">{title.description}</p>
            </section>
          )}

          <section className="mt-8">
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-zinc-400">
              Season {ep.season} කථාංග
            </h2>
            <ul className="flex flex-wrap gap-2 text-sm">
              {seasonEpisodes.map((e) => (
                <li key={e.slug}>
                  {e.slug === ep.slug ? (
                    <span className="block rounded bg-brand px-2.5 py-1 font-semibold text-black">{e.code}</span>
                  ) : (
                    <Link prefetch={false} href={`${seriesUrl}/${e.slug}`} title={nameOf(e)} className="block rounded bg-white/5 px-2.5 py-1 text-zinc-200 hover:bg-brand hover:text-black">
                      {e.code}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <HowToUse name={`${title.title} ${ep.code}`} />
        </div>
      </div>
    </article>
  );

  return (
    <div className="relative">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "TVEpisode",
          name: info?.n ? `${title.title} ${ep.code}: ${info.n}` : `${title.title} ${ep.code}`,
          episodeNumber: ep.episode,
          ...(info?.d ? { datePublished: info.d } : {}),
          url: `${SITE_URL}${pageUrl}`,
          inLanguage: title.language,
          partOfSeason: { "@type": "TVSeason", seasonNumber: ep.season },
          partOfSeries: {
            "@type": "TVSeries",
            name: title.title,
            url: `${SITE_URL}${seriesUrl}`,
            ...(title.imdbId ? { sameAs: `https://www.imdb.com/title/${title.imdbId}/` } : {}),
          },
          ...(title.poster ? { image: title.poster.startsWith("/") ? `${SITE_URL}${title.poster}` : title.poster } : {}),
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
            { "@type": "ListItem", position: 3, name: title.title, item: `${SITE_URL}${seriesUrl}` },
            { "@type": "ListItem", position: 4, name: ep.code, item: `${SITE_URL}${pageUrl}` },
          ],
        }}
      />
      {title.adult ? <AgeGate>{content}</AgeGate> : content}
    </div>
  );
}
