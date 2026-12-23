import type { MetadataRoute } from "next";
import { siteUrl } from "@/site";

export default function robots(): MetadataRoute.Robots {
  // Plans are shareable by link but should not be indexed.
  return { rules: [{ userAgent: "*", allow: "/", disallow: ["/plan/", "/api/"] }], sitemap: `${siteUrl()}/sitemap.xml` };
}
