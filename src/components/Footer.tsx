import Link from "next/link";
import { CATEGORIES } from "@/lib/categories";
import { SITE_NAME, SITE_TAGLINE_SI } from "@/lib/site";

export default function Footer() {
  return (
    <footer className="mt-16 border-t border-white/5 bg-zinc-950">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:grid-cols-2">
        <div>
          <p className="text-lg font-bold text-white">{SITE_NAME}</p>
          <p className="mt-2 text-sm text-zinc-400">{SITE_TAGLINE_SI}</p>
          <p className="mt-4 text-xs leading-relaxed text-zinc-500">
            මෙම වෙබ් අඩවියේ ඇත්තේ උපසිරැසි ගොනු පමණි. චිත්‍රපට හෝ වීඩියෝ ගොනු අප සතුව නැත.
            <br />
            This site only provides subtitle files. We do not host any video content.
          </p>
        </div>
        <nav aria-label="Footer categories">
          <p className="mb-2 text-sm font-semibold text-zinc-300">කාණ්ඩ</p>
          <ul className="grid grid-cols-2 gap-1 text-sm sm:grid-cols-3">
            {CATEGORIES.map((c) => (
              <li key={c.slug}>
                <Link href={`/category/${c.slug}`} className="text-zinc-400 hover:text-brand">
                  {c.label} Sinhala Subtitles
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <p className="border-t border-white/5 py-4 text-center text-xs text-zinc-500">
        © {new Date().getFullYear()} {SITE_NAME}
      </p>
    </footer>
  );
}
