import type { MetadataRoute } from "next";
import { PROCESSES } from "@/domain/processes/registry";
import { siteUrl } from "@/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/sandbox", "/processes", ...PROCESSES.map((p) => `/processes/${p.id}`), "/privacy", "/terms"].map((path) => ({
    url: `${siteUrl()}${path}`,
    changeFrequency: "monthly",
    priority: path === "" ? 1 : 0.6,
  }));
}
