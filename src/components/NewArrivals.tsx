import Link from "next/link";
import type { Title } from "@/lib/types";
import Poster from "./Poster";

/** How many posters load right away; the rest load lazily as they scroll in. */
const EAGER = 4;

function Card({ title, index, copy }: { title: Title; index: number; copy: boolean }) {
  return (
    <Link
      prefetch={false}
      href={`/subtitle/${title.slug}`}
      title={`${title.title} Sinhala Subtitles`}
      // The second copy exists only to make the loop seamless: hidden from screen readers and keyboard.
      aria-hidden={copy || undefined}
      tabIndex={copy ? -1 : undefined}
      className="group relative mr-3 block h-44 w-[7.33rem] shrink-0 overflow-hidden rounded-lg ring-1 ring-white/10 transition hover:ring-brand/70 sm:h-52 sm:mr-4 sm:w-[8.67rem]"
    >
      <Poster
        src={title.poster}
        alt={copy ? "" : `${title.title}${title.year ? ` (${title.year})` : ""}`}
        eager={!copy && index < EAGER}
        className="h-full w-full transition duration-300 group-hover:scale-105"
      />
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent px-2 pb-1.5 pt-6 text-xs font-semibold text-white line-clamp-2">
        {title.title}
      </span>
      {title.type === "tv" && (
        <span className="absolute left-1.5 top-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-bold uppercase text-brand">
          TV
        </span>
      )}
    </Link>
  );
}

/** Scrolling strip of the newest titles' posters. CSS only; still for reduced-motion users. */
export default function NewArrivals({ titles }: { titles: Title[] }) {
  const items = titles.filter((t) => t.poster && !t.adult);
  if (items.length < 4) return null;

  // ~4 s per poster keeps the speed the same whatever the count.
  const duration = `${items.length * 4}s`;

  return (
    <section aria-labelledby="new-arrivals-heading" className="mt-6">
      <h2 id="new-arrivals-heading" className="mb-3 text-lg font-bold text-white">
        අලුතින් එක් වූ <span className="text-sm font-normal text-zinc-400">/ New arrivals</span>
      </h2>
      <div className="marquee relative overflow-hidden rounded-xl">
        <div className="marquee-track flex w-max" style={{ animationDuration: duration }}>
          {items.map((t, i) => (
            <Card key={t.slug} title={t} index={i} copy={false} />
          ))}
          {items.map((t, i) => (
            <Card key={`copy-${t.slug}`} title={t} index={i} copy />
          ))}
        </div>
        <div className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-[#09090b] to-transparent" />
        <div className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[#09090b] to-transparent" />
      </div>
    </section>
  );
}
