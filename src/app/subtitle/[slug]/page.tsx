import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import SponsorSlot from "@/components/SponsorSlot";
import AgeGate from "@/components/AgeGate";
import SubtitleRow from "@/components/SubtitleRow";
import JsonLd from "@/components/JsonLd";
import Poster from "@/components/Poster";
import { getCategory, kindLabel, typeCategory } from "@/lib/categories";
import { getSubtitles, getTitle } from "@/lib/data";
import { episodeCode, episodeSlug, formatDate, pad2 } from "@/lib/format";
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
  // TV: a table of episodes per season; each row opens that episode's page, where the files are downloaded.
  type EpRow = { slug: string; season: number; episode: number; files: number };
  const seasons = new Map<number, Map<string, EpRow>>();
  const loose: Subtitle[] = []; // files with no episode number (e.g. season packs) stay downloadable here
  for (const s of subs) {
    const slug = episodeSlug(s.season, s.episode);
    if (!slug) {
      loose.push(s);
      continue;
    }
    const eps = seasons.get(s.season!) ?? new Map<string, EpRow>();
    seasons.set(s.season!, eps);
    const row = eps.get(slug) ?? { slug, season: s.season!, episode: s.episode!, files: 0 };
    row.files += 1;
    eps.set(slug, row);
  }
  const ordered = [...seasons.entries()].sort((a, b) => a[0] - b[0]);
  return (
    <div className="space-y-3">
      {ordered.map(([season, eps], i) => {
        const rows = [...eps.values()].sort((a, b) => a.episode - b.episode);
        return (
          <details key={season} open={i === ordered.length - 1} className="group rounded-lg border border-white/5 bg-zinc-900">
            <summary className="flex cursor-pointer items-center justify-between px-4 py-3 font-semibold text-white">
              <span>Season {pad2(season)}</span>
              <span className="text-xs font-normal text-zinc-400">
                කථාංග {rows.length} <span className="ml-1 inline-block transition group-open:rotate-180">▾</span>
              </span>
            </summary>
            <div className="overflow-x-auto border-t border-white/5">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase tracking-wider text-zinc-500">
                  <tr>
                    <th scope="col" className="px-4 py-2 font-medium">කථාංගය</th>
                    <th scope="col" className="px-4 py-2 font-medium">නම</th>
                    <th scope="col" className="hidden px-4 py-2 font-medium sm:table-cell">විකාශය</th>
                    <th scope="col" className="hidden px-4 py-2 text-right font-medium sm:table-cell">ගොනු</th>
                    <th scope="col" className="px-4 py-2"><span className="sr-only">විවෘත කරන්න</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {rows.map((r) => {
                    const info = title.episodeInfo?.[r.slug];
                    const href = `/subtitle/${title.slug}/${r.slug}`;
                    const code = episodeCode(r.season, r.episode);
                    return (
                      <tr key={r.slug} className="group/row hover:bg-white/5">
                        <td className="whitespace-nowrap px-4 py-3">
                          <Link prefetch={false} href={href} className="rounded bg-brand/15 px-1.5 py-0.5 text-xs font-bold text-brand">{code}</Link>
                        </td>
                        <td className="px-4 py-3">
                          <Link prefetch={false} href={href} className="text-white group-hover/row:text-brand">
                            {info?.n || `කථාංගය ${r.episode}`}
                          </Link>
                        </td>
                        <td className="hidden whitespace-nowrap px-4 py-3 text-zinc-400 sm:table-cell">{siDate(info?.d) || "—"}</td>
                        <td className="hidden px-4 py-3 text-right text-zinc-400 sm:table-cell">{r.files}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <Link
                            prefetch={false}
                            href={href}
                            aria-label={`${code} සිංහල උපසිරැසි`}
                            className="inline-flex items-center gap-1 rounded-md bg-brand px-3 py-1.5 text-xs font-bold text-black shadow-md shadow-brand/30 transition hover:bg-amber-300 group-hover/row:bg-amber-300"
                          >
                            බාගන්න →
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </details>
        );
      })}
      {loose.length > 0 && (
        <details open={!ordered.length} className="group rounded-lg border border-white/5 bg-zinc-900">
          <summary className="flex cursor-pointer items-center justify-between px-4 py-3 font-semibold text-white">
            <span>Other</span>
            <span className="text-xs font-normal text-zinc-400">
              ගොනු {loose.length} <span className="ml-1 inline-block transition group-open:rotate-180">▾</span>
            </span>
          </summary>
          <ul className="divide-y divide-white/5 border-t border-white/5">
            {loose.map((s) => (
              <SubtitleRow key={s.id} sub={s} />
            ))}
          </ul>
        </details>
      )}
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
        <Link prefetch={false} href="/" className="hover:text-brand">මුල් පිටුව</Link> /{" "}
        <Link prefetch={false} href={`/category/${typeCat.slug}`} className="hover:text-brand">{typeCat.label}</Link> /{" "}
        <span className="text-zinc-300">{title.title}</span>
      </nav>

      <div className="mt-4 grid gap-6 md:grid-cols-[260px_1fr] md:gap-10 lg:grid-cols-[300px_1fr]">
        <div className="mx-auto w-48 md:w-full">
          <Poster src={title.poster} alt={`${name} poster`} eager className="aspect-[2/3] w-full rounded-xl shadow-2xl ring-1 ring-white/10" />
          {/* Sponsor in the empty column under the poster; on smaller screens it goes under the subtitle list. */}
          <div className="sticky top-28 mt-6 hidden lg:block">
            <SponsorSlot spot="title" />
          </div>
        </div>

        <div className="min-w-0">
          <h1 className="text-3xl font-extrabold text-white sm:text-4xl">
            {name}
            <span className="mt-1 block text-lg font-semibold text-brand">{kindLabel(title)} Sinhala Sub · Sinhala Subtitles Download · සිංහල උපසිරැසි</span>
          </h1>
          {title.titleSi && <p className="mt-1 text-zinc-300">{title.titleSi}</p>}

          <ul className="mt-4 flex flex-wrap gap-2 text-xs">
            <li className="rounded-full bg-white/5 px-3 py-1 text-zinc-200">{title.type === "tv" ? "TV Series" : "Movie"}</li>
            {lang && (
              <li>
                <Link prefetch={false} href={`/category/${lang.slug}`} className="block rounded-full bg-white/5 px-3 py-1 text-zinc-200 hover:bg-brand hover:text-black">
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
              {title.type === "tv" ? "කථාංග සිංහල උපසිරැසි" : "සිංහල උපසිරැසි ගොනු"}{" "}
              <span className="text-sm font-normal text-zinc-400">({title.type === "tv" ? episodeCount : subs.length})</span>
            </h2>
            <SubtitleList title={title} subs={subs} />
            <p className="mt-3 text-xs text-zinc-500">
              {title.type === "tv"
                ? "කථාංගයක් තෝරා එහි පිටුවෙන් ඔබේ වීඩියෝවේ release නමට ගැලපෙන උපසිරැසි ගොනුව බාගන්න."
                : "උපසිරැසි නොගැලපේ නම්, ඔබේ වීඩියෝවේ release නමට ගැලපෙන ගොනුව තෝරන්න."}
            </p>
          </section>

          <SponsorSlot spot="title" className="mt-8 lg:hidden" />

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
