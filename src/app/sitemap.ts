import type { MetadataRoute } from "next";
import { FORMS } from "@/domain/forms/registry";
import { PROCESSES } from "@/domain/processes/registry";
import { siteUrl } from "@/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/sandbox", "/processes", "/money", "/year", "/email", ...PROCESSES.map((p) => `/processes/${p.id}`), ...FORMS.map((f) => `/forms/${f.id}`), "/privacy", "/terms"].map((path) => ({
    url: `${siteUrl()}${path}`,
    changeFrequency: "monthly",
    priority: path === "" ? 1 : 0.6,
  }));
}
