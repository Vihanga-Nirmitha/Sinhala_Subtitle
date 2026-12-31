import Link from "next/link";
import { CATEGORIES } from "@/lib/categories";
import { SITE_NAME, TELEGRAM_URL } from "@/lib/site";
import LogoMark from "./LogoMark";

// Links across the site use prefetch={false}: preloading every visible link rebuilt pages nobody opened,
// which cost Vercel function time and Firestore reads.
export default function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-white/5 bg-zinc-950/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 sm:flex-nowrap py-3">
        <Link prefetch={false} href="/" className="flex shrink-0 items-center gap-2 text-xl font-extrabold tracking-tight text-white">
          <LogoMark />
          <span>
            <span className="text-brand">සිං</span>
            {SITE_NAME}
          </span>
        </Link>
        <form action="/search" method="get" role="search" className="order-last flex w-full sm:order-none sm:ml-auto sm:max-w-md">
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
        <a
          href={TELEGRAM_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Telegram චැනලයට එක්වන්න / Join our Telegram channel"
          className="ml-auto flex h-9 shrink-0 items-center gap-2 rounded-md bg-sky-500 px-3 sm:ml-0 sm:h-10 text-sm font-semibold text-black hover:bg-sky-400"
        >
          <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor">
            <path d="M21.9 4.3 18.7 19.6c-.2 1-.9 1.3-1.7.8l-4.9-3.6-2.3 2.3c-.3.3-.5.5-1 .5l.4-5 9.1-8.2c.4-.4-.1-.6-.6-.2L6.400 13.200 1.600 11.700c-1-.3-1-1 .2-1.500L20.600 2.900c.9-.3 1.600.2 1.300 1.400Z" />
          </svg>
          <span>Telegram</span>
        </a>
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
