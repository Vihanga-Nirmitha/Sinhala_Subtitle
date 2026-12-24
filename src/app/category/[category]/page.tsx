import type { Metadata } from "next";
import { notFound } from "next/navigation";
import AdSlot from "@/components/AdSlot";
import SideAds from "@/components/SideAds";
import AgeGate from "@/components/AgeGate";
import { TitleGrid } from "@/components/TitleCard";
import { CATEGORIES, getCategory } from "@/lib/categories";
import { getTitlesByCategory } from "@/lib/data";

// No timed refresh: rebuilt only when an upload or admin edit changes this page (revalidatePath),
// so visitors see new uploads on their next page load without repeated Firestore reads.
export const revalidate = false;

type Props = { params: Promise<{ category: string }> };

export function generateStaticParams() {
  return CATEGORIES.map((c) => ({ category: c.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { category } = await params;
  const c = getCategory(category);
  if (!c) return { title: "Not found" };
  const title = `${c.label} Sinhala Subtitles | ${c.labelSi} සිංහල උපසිරැසි`;
  return {
    title,
    description: `නවතම ${c.labelSi} සඳහා සිංහල උපසිරැසි නොමිලේ බාගත කරන්න. Download ${c.label} Sinhala subtitles.`,
    alternates: { canonical: `/category/${c.slug}` },
    openGraph: { title, url: `/category/${c.slug}` },
    robots: c.slug === "adult" ? { index: false } : undefined,
  };
}

export default async function CategoryPage({ params }: Props) {
  const { category } = await params;
  const c = getCategory(category);
  if (!c) notFound();
  const titles = await getTitlesByCategory(c.slug, 120);

  const body = (
    <>
      <h1 className="mt-8 text-3xl font-extrabold text-white">
        {c.label} <span className="text-brand">Sinhala Subtitles</span>
      </h1>
      <p className="mt-1 text-zinc-400">{c.labelSi} – සිංහල උපසිරැසි</p>
      <div className="mt-6">
        {titles.length ? (
          <TitleGrid titles={titles} />
        ) : (
          <p className="py-16 text-center text-zinc-400">මෙම කාණ්ඩයේ තවම කිසිවක් නැත.</p>
        )}
      </div>
      {titles.length > 0 && <AdSlot />}
      {titles.length > 0 && <SideAds />}
    </>
  );

  return c.slug === "adult" ? <AgeGate>{body}</AgeGate> : body;
}
