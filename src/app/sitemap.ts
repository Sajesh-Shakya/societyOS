import type { MetadataRoute } from "next";
import { siteUrl } from "@/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/sandbox", "/privacy", "/terms"].map((path) => ({
    url: `${siteUrl()}${path}`,
    changeFrequency: "monthly",
    priority: path === "" ? 1 : 0.6,
  }));
}
