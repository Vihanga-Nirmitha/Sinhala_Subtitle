import type { MetadataRoute } from "next";
import { CATEGORIES } from "@/lib/categories";
import { getSearchIndex } from "@/lib/data";
import { SITE_URL } from "@/lib/site";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries = await getSearchIndex();
  return [
    { url: SITE_URL, changeFrequency: "daily", priority: 1 },
    ...CATEGORIES.filter((c) => c.slug !== "adult").map((c) => ({
      url: `${SITE_URL}/category/${c.slug}`,
      changeFrequency: "daily" as const,
      priority: 0.7,
    })),
    ...entries
      .filter((e) => !e.adult)
      .map((e) => ({
        url: `${SITE_URL}/subtitle/${e.slug}`,
        lastModified: e.updatedAt ? new Date(e.updatedAt) : undefined,
        changeFrequency: "weekly" as const,
        priority: 0.8,
      })),
  ];
}
