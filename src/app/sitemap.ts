import type { MetadataRoute } from "next";
export default function sitemap(): MetadataRoute.Sitemap {
  if (process.env.APP_ENV !== "production") return [];
  return [{ url: "https://globalmemory.io", changeFrequency: "weekly", priority: 1 }, { url: "https://globalmemory.io/integrations", changeFrequency: "monthly", priority: 0.8 }];
}
