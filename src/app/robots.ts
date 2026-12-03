import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/api/",
          "/buyer",
          "/exhibitor",
          "/admin",
          "/messages",
          "/disputes",
          "/payments",
          "/calls",
          "/notifications",
        ],
      },
    ],
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
