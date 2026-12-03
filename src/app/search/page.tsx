import type { Metadata } from "next";
import { headers } from "next/headers";
import { after } from "next/server";
import { TitleGrid } from "@/components/TitleCard";
import { getSearchIndex } from "@/lib/data";
import { logMissedSearch } from "@/lib/server/missedSearches";
import type { Title } from "@/lib/types";

export const metadata: Metadata = {
  title: "සොයන්න / Search",
  robots: { index: false, follow: true },
};

type Props = { searchParams: Promise<{ q?: string }> };

export default async function SearchPage({ searchParams }: Props) {
  const { q = "" } = await searchParams;
  const term = q.trim().toLowerCase();
  const index = await getSearchIndex();

  const results: Title[] = term
    ? index
        .filter((e) =>
          [e.title, e.titleSi ?? "", String(e.year ?? "")].some((f) => f.toLowerCase().includes(term)),
        )
        .slice(0, 60)
        .map((e) => ({
          ...e,
          genres: [],
          categories: [],
          description: "",
          downloads: 0,
          subtitleCount: 0,
          createdAt: 0,
        }))
    : [];

  // Nothing found: remember what people wanted (scripts/search-first.mjs -> searchfirst.txt for the scan).
  // Runs after the response so the page isn't slower.
  if (term && !results.length) {
    const userAgent = (await headers()).get("user-agent") ?? "";
    after(() => logMissedSearch(q, userAgent));
  }

  return (
    <>
      <h1 className="mt-8 text-2xl font-bold text-white">
        {term ? (
          <>
            &ldquo;{q}&rdquo; සඳහා ප්‍රතිඵල <span className="text-zinc-400">({results.length})</span>
          </>
        ) : (
          "සොයන්න"
        )}
      </h1>
      <form action="/search" className="mt-4 flex max-w-xl">
        <input
          name="q"
          type="search"
          defaultValue={q}
          aria-label="Search"
          className="w-full rounded-l-md border border-white/10 bg-zinc-900 px-3 py-2 text-white focus:border-brand focus:outline-none"
        />
        <button className="rounded-r-md bg-brand px-4 font-semibold text-black">සොයන්න</button>
      </form>
      <div className="mt-6">
        {results.length ? (
          <TitleGrid titles={results} />
        ) : (
          term && <p className="py-16 text-center text-zinc-400">කිසිවක් හමු නොවීය. / Nothing found.</p>
        )}
      </div>
    </>
  );
}
