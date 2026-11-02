import type { MetadataRoute } from "next";
import { integrations } from "@/content/integrations";
export default function sitemap(): MetadataRoute.Sitemap {
  if (process.env.APP_ENV !== "production") return [];
  return [{ url: "https://globalmemory.io", changeFrequency: "weekly", priority: 1 }, { url: "https://globalmemory.io/integrations", changeFrequency: "monthly", priority: 0.8 },{url:"https://globalmemory.io/shared-ai-memory",changeFrequency:"monthly",priority:0.8},...(["docs", "pricing"].map(path => ({ url: `https://globalmemory.io/${path}`, changeFrequency: "monthly" as const, priority: 0.8 }))),...integrations.map(({slug}) => ({url:`https://globalmemory.io/integrations/${slug}`,changeFrequency:"monthly" as const,priority:0.8}))];
}
