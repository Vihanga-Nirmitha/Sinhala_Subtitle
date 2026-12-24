import Link from "next/link";
import AdSlot from "@/components/AdSlot";
import SideAds from "@/components/SideAds";
import ComingSoon from "@/components/ComingSoon";
import NewArrivals from "@/components/NewArrivals";
import Poster from "@/components/Poster";
import Section from "@/components/Section";
import { CATEGORIES } from "@/lib/categories";
import { getLatestTitles, getPopularTitles, getTitlesByCategory } from "@/lib/data";
import { SITE_TAGLINE_SI } from "@/lib/site";

// No timed refresh: rebuilt only when an upload or admin edit changes this page (revalidatePath),
// so visitors see new uploads on their next page load without repeated Firestore reads.
export const revalidate = false;

export default async function HomePage() {
  // 18+ titles only appear in the 18+ category (the queries leave them out of these rows).
  const [latest, popular, movies, tv] = await Promise.all([
    getLatestTitles(12),
    getPopularTitles(12),
    getTitlesByCategory("movies", 12),
    getTitlesByCategory("tv-series", 12),
  ]);
  const heroPosters = popular.filter((t) => t.poster && !t.adult).slice(0, 6);

  return (
    <>
      <section className="relative mt-6 overflow-hidden rounded-2xl bg-zinc-900 ring-1 ring-white/5">
        {heroPosters.length >= 3 && (
          // Decorative collage of popular posters, faded behind the text.
          <div aria-hidden className="pointer-events-none absolute inset-0">
            <div className="absolute -right-10 top-1/2 flex -translate-y-1/2 -rotate-6 gap-3 sm:right-0">
              {heroPosters.map((t, i) => (
                <div
                  key={t.slug}
                  className={`h-48 w-32 shrink-0 overflow-hidden rounded-lg ring-1 ring-white/10 sm:h-56 sm:w-36 ${i % 2 ? "translate-y-8" : "-translate-y-4"}`}
                >
                  <Poster src={t.poster} alt="" eager className="h-full w-full" />
                </div>
              ))}
            </div>
            <div className="absolute inset-0 bg-gradient-to-r from-zinc-950 via-zinc-950/85 to-zinc-950/30" />
            <div className="absolute inset-0 bg-gradient-to-br from-amber-500/20 via-transparent to-transparent" />
          </div>
        )}
        <div className="relative px-6 py-10 sm:px-10 sm:py-14">
          <h1 className="max-w-2xl text-3xl font-extrabold leading-tight text-white sm:text-4xl">{SITE_TAGLINE_SI}</h1>
          <p className="mt-3 max-w-xl text-zinc-300">
            Download free Sinhala subtitles for the latest English, Hindi, Tamil, Telugu and Korean movies and TV series.
          </p>
        </div>
      </section>

      <NewArrivals titles={latest} />

      <section className="mt-8" aria-labelledby="cat-heading">
        <h2 id="cat-heading" className="mb-3 text-lg font-bold text-white">
          කාණ්ඩ <span className="text-sm font-normal text-zinc-400">/ Categories</span>
        </h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {CATEGORIES.map((c) => (
            <Link
              key={c.slug}
              href={`/category/${c.slug}`}
              className={`rounded-lg border px-4 py-3 transition hover:-translate-y-0.5 ${
                c.slug === "adult"
                  ? "border-red-500/30 bg-red-500/10 hover:border-red-500"
                  : "border-white/5 bg-zinc-900 hover:border-brand/60"
              }`}
            >
              <span className="block font-semibold text-white">{c.label}</span>
              <span className="block text-xs text-zinc-400">{c.labelSi}</span>
            </Link>
          ))}
        </div>
      </section>

      <Section heading="නවතම උපසිරැසි" subheading="Latest subtitles" titles={latest} />
      <Section heading="ජනප්‍රියම" subheading="Most popular" titles={popular} />
      <AdSlot />
      <Section heading="චිත්‍රපට" subheading="Movies" href="/category/movies" titles={movies} />
      <Section heading="ටීවී කතාමාලා" subheading="TV series" href="/category/tv-series" titles={tv} />
      <AdSlot />
      <ComingSoon />
      <SideAds />

      {!latest.length && !popular.length && (
        <p className="mt-16 text-center text-zinc-400">තවම කිසිදු චිත්‍රපටයක් එක් කර නැත. / No titles yet.</p>
      )}
    </>
  );
}
