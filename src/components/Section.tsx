import Link from "next/link";
import type { Title } from "@/lib/types";
import { TitleGrid } from "./TitleCard";

export default function Section({
  heading,
  subheading,
  href,
  titles,
}: {
  heading: string;
  subheading?: string;
  href?: string;
  titles: Title[];
}) {
  if (!titles.length) return null;
  return (
    <section className="mt-10">
      <div className="mb-4 flex items-end justify-between gap-4 border-l-4 border-brand pl-3">
        <div>
          <h2 className="text-xl font-bold text-white sm:text-2xl">{heading}</h2>
          {subheading && <p className="text-xs uppercase tracking-wider text-zinc-400">{subheading}</p>}
        </div>
        {href && (
          <Link prefetch={false} href={href} className="shrink-0 text-sm text-brand hover:underline">
            සියල්ල බලන්න →
          </Link>
        )}
      </div>
      <TitleGrid titles={titles} />
    </section>
  );
}
