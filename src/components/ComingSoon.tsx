import { getCategory } from "@/lib/categories";
import { upcomingFilms } from "@/lib/coming-soon";

function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

/** Homepage list of films whose Sinhala subtitles are on the way. Plain text cards: no posters yet. */
export default function ComingSoon() {
  const films = upcomingFilms();
  if (!films.length) return null;

  return (
    <section className="mt-10" aria-labelledby="coming-soon-heading">
      <div className="mb-4 border-l-4 border-brand pl-3">
        <h2 id="coming-soon-heading" className="text-xl font-bold text-white sm:text-2xl">
          ළඟදීම
        </h2>
        <p className="text-xs uppercase tracking-wider text-zinc-400">Coming soon</p>
      </div>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {films.map((f) => {
          const lang = getCategory(f.language);
          return (
            <li
              key={`${f.title}-${f.date}`}
              className="flex items-center gap-3 rounded-lg border border-white/5 bg-zinc-900 px-4 py-3"
            >
              <span className="w-16 shrink-0 text-center text-sm font-bold text-brand">
                {f.dateLabel ?? formatDate(f.date)}
              </span>
              <span className="min-w-0">
                <span className="block truncate font-semibold text-white">{f.title}</span>
                <span className="block truncate text-xs text-zinc-400">
                  {lang?.label ?? f.language}
                  {f.note ? ` · ${f.note}` : ""}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
