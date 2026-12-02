import type { MetadataRoute } from "next";
import { CATEGORIES } from "@/lib/categories";
import { getSearchIndex, getSubtitles } from "@/lib/data";
import { episodeSlug } from "@/lib/format";
import { SITE_URL } from "@/lib/site";

// Every 6 hours: episode pages need one subtitle query per TV series, so keep Firestore reads low.
export const revalidate = 21600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries = (await getSearchIndex()).filter((e) => !e.adult);

  // One page per TV episode that has subtitles (/subtitle/<series>/s01e03).
  const episodes = (
    await Promise.all(
      entries
        .filter((e) => e.type === "tv")
        .map(async (e) => {
          const latest = new Map<string, number>();
          for (const s of await getSubtitles(e.slug)) {
            const ep = episodeSlug(s.season, s.episode);
            if (ep) latest.set(ep, Math.max(latest.get(ep) ?? 0, s.createdAt));
          }
          return [...latest].map(([ep, at]) => ({
            url: `${SITE_URL}/subtitle/${e.slug}/${ep}`,
            lastModified: at ? new Date(at) : undefined,
            changeFrequency: "monthly" as const,
            priority: 0.6,
          }));
        }),
    )
  ).flat();

  return [
    { url: SITE_URL, changeFrequency: "daily", priority: 1 },
    ...CATEGORIES.filter((c) => c.slug !== "adult").map((c) => ({
      url: `${SITE_URL}/category/${c.slug}`,
      changeFrequency: "daily" as const,
      priority: 0.7,
    })),
    ...entries.map((e) => ({
      url: `${SITE_URL}/subtitle/${e.slug}`,
      lastModified: e.updatedAt ? new Date(e.updatedAt) : undefined,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
    ...episodes,
  ];
}
