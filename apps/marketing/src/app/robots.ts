import type { MetadataRoute } from "next";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3001";
const isPublicSite = !siteUrl.includes("localhost");

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: isPublicSite ? "/" : [],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
