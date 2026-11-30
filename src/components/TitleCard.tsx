import Link from "next/link";
import { getCategory } from "@/lib/categories";
import type { Title } from "@/lib/types";
import Poster from "./Poster";

export default function TitleCard({ title }: { title: Title }) {
  const lang = getCategory(title.language);
  return (
    <Link
      href={`/subtitle/${title.slug}`}
      className="group block overflow-hidden rounded-lg bg-zinc-900 ring-1 ring-white/5 transition hover:-translate-y-0.5 hover:ring-brand/60"
      title={`${title.title} Sinhala Subtitles`}
    >
      <div className="relative aspect-[2/3] overflow-hidden">
        <Poster
          src={title.poster}
          alt={`${title.title}${title.year ? ` (${title.year})` : ""}`}
          className={`h-full w-full transition duration-300 group-hover:scale-105 ${title.adult ? "blur-md" : ""}`}
        />
        <div className="absolute left-2 top-2 flex gap-1">
          <span className="rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brand">
            {title.type === "tv" ? "TV" : "Movie"}
          </span>
          {title.adult && (
            <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">18+</span>
          )}
        </div>
        {title.imdbRating ? (
          <span className="absolute right-2 top-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-bold text-yellow-300">
            ★ {title.imdbRating.toFixed(1)}
          </span>
        ) : null}
      </div>
      <div className="p-2.5">
        <h3 className="line-clamp-1 text-sm font-semibold text-zinc-100 group-hover:text-brand">{title.title}</h3>
        <p className="mt-0.5 flex justify-between text-xs text-zinc-400">
          <span>{title.year ?? ""}</span>
          <span>{lang?.label ?? title.language}</span>
        </p>
      </div>
    </Link>
  );
}

export function TitleGrid({ titles }: { titles: Title[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 sm:gap-4">
      {titles.map((t) => (
        <TitleCard key={t.slug} title={t} />
      ))}
    </div>
  );
}
