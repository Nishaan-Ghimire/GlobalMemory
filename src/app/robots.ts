import type { MetadataRoute } from "next";
export default function robots(): MetadataRoute.Robots {
  const production = process.env.APP_ENV === "production";
  return { rules: production ? { userAgent: "*", allow: ["/$", "/integrations$"], disallow: ["/dashboard", "/api/", "/oauth/", "/sign-in", "/sign-up", "/auth/", "/mcp"] } : { userAgent: "*", disallow: "/" }, ...(production ? { sitemap: "https://globalmemory.io/sitemap.xml" } : {}) };
}
