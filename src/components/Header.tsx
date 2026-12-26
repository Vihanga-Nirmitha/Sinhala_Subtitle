import Link from "next/link";
import { CATEGORIES } from "@/lib/categories";
import { SITE_NAME } from "@/lib/site";
import LogoMark from "./LogoMark";

// Links across the site use prefetch={false}: preloading every visible link rebuilt pages nobody opened,
// which cost Vercel function time and Firestore reads.
export default function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-white/5 bg-zinc-950/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3">
        <Link prefetch={false} href="/" className="flex shrink-0 items-center gap-2 text-xl font-extrabold tracking-tight text-white">
          <LogoMark />
          <span>
            <span className="text-brand">සිං</span>
            {SITE_NAME}
          </span>
        </Link>
        <form action="/search" method="get" role="search" className="ml-auto flex w-full max-w-md">
          <label htmlFor="q" className="sr-only">
            Search
          </label>
          <input
            id="q"
            name="q"
            type="search"
            placeholder="චිත්‍රපටයක් සොයන්න…"
            className="w-full rounded-l-md border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-brand focus:outline-none"
          />
          <button type="submit" className="rounded-r-md bg-brand px-4 text-sm font-semibold text-black hover:bg-amber-300">
            සොයන්න
          </button>
        </form>
      </div>
      <nav aria-label="Categories" className="mx-auto max-w-7xl overflow-x-auto px-4 pb-2">
        <ul className="flex gap-1 whitespace-nowrap text-sm">
          <li>
            <Link prefetch={false} href="/" className="block rounded px-3 py-1.5 text-zinc-300 hover:bg-white/5 hover:text-white">
              මුල් පිටුව
            </Link>
          </li>
          <li>
            <Link prefetch={false} href="/player" className="block rounded px-3 py-1.5 font-semibold text-brand hover:bg-white/5">
              ▶ ප්ලේයරය
            </Link>
          </li>
          {CATEGORIES.map((c) => (
            <li key={c.slug}>
              <Link
                prefetch={false}
                href={`/category/${c.slug}`}
                className={`block rounded px-3 py-1.5 hover:bg-white/5 hover:text-white ${
                  c.slug === "adult" ? "text-red-400" : "text-zinc-300"
                }`}
              >
                {c.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
