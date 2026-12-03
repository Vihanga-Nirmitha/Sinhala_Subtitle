import Link from "next/link";
import NewArrivals from "@/components/NewArrivals";
import Section from "@/components/Section";
import { CATEGORIES } from "@/lib/categories";
import { getLatestTitles, getPopularTitles, getTitlesByCategory } from "@/lib/data";
import { SITE_TAGLINE_SI } from "@/lib/site";

export const revalidate = 600;

export default async function HomePage() {
  const [latest, popular, movies, tv] = await Promise.all([
    getLatestTitles(12),
    getPopularTitles(12),
    getTitlesByCategory("movies", 12),
    getTitlesByCategory("tv-series", 12),
  ]);

  return (
    <>
      <section className="mt-6 overflow-hidden rounded-2xl bg-gradient-to-br from-amber-500/20 via-zinc-900 to-zinc-950 px-6 py-8 ring-1 ring-white/5 sm:px-10 sm:py-10">
        <h1 className="max-w-3xl text-3xl font-extrabold leading-tight text-white sm:text-4xl">
          {SITE_TAGLINE_SI}
        </h1>
        <p className="mt-3 max-w-2xl text-zinc-300">
          Download free Sinhala subtitles for the latest English, Hindi, Tamil, Telugu and Korean movies and TV series.
        </p>
        <form action="/search" method="get" className="mt-6 flex max-w-xl">
          <input
            name="q"
            type="search"
            aria-label="Search subtitles"
            placeholder="චිත්‍රපටයේ හෝ කතාමාලාවේ නම…"
            className="w-full rounded-l-lg border border-white/10 bg-zinc-950/80 px-4 py-3 text-white placeholder:text-zinc-500 focus:border-brand focus:outline-none"
          />
          <button className="rounded-r-lg bg-brand px-6 font-semibold text-black hover:bg-amber-300">සොයන්න</button>
        </form>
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
      <Section heading="චිත්‍රපට" subheading="Movies" href="/category/movies" titles={movies} />
      <Section heading="ටීවී කතාමාලා" subheading="TV series" href="/category/tv-series" titles={tv} />

      {!latest.length && !popular.length && (
        <p className="mt-16 text-center text-zinc-400">තවම කිසිදු චිත්‍රපටයක් එක් කර නැත. / No titles yet.</p>
      )}
    </>
  );
}
