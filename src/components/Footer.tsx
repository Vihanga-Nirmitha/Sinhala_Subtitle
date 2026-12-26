import Link from "next/link";
import { CATEGORIES } from "@/lib/categories";
import { CONTACT_EMAIL, SITE_NAME, SITE_TAGLINE_SI } from "@/lib/site";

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
                <Link prefetch={false} href={`/category/${c.slug}`} className="text-zinc-400 hover:text-brand">
                  {c.label} Sinhala Subtitles
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="border-t border-white/5 py-4 text-center text-xs text-zinc-500">
        <nav aria-label="Site information" className="mb-2 flex flex-wrap justify-center gap-x-4 gap-y-1">
          <Link prefetch={false} href="/about" className="hover:text-brand">අප ගැන / About</Link>
          <Link prefetch={false} href="/contact" className="hover:text-brand">අප අමතන්න / Contact</Link>
          <Link prefetch={false} href="/advertise" className="hover:text-brand">දැන්වීම් / Advertise</Link>
          <Link prefetch={false} href="/privacy" className="hover:text-brand">Privacy Policy</Link>
          <Link prefetch={false} href="/terms" className="hover:text-brand">Terms of Use</Link>
          <Link prefetch={false} href="/dmca" className="hover:text-brand">DMCA</Link>
          <a href={`mailto:${CONTACT_EMAIL}`} className="hover:text-brand">{CONTACT_EMAIL}</a>
        </nav>
        © {new Date().getFullYear()} {SITE_NAME}
      </div>
    </footer>
  );
}
