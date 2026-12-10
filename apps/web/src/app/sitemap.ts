import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();

  return [
    {
      url: "https://kiranojhanp.github.io/yeti/",
      lastModified,
      changeFrequency: "monthly",
      priority: 1,
    },
    {
      url: "https://kiranojhanp.github.io/yeti/playground/",
      lastModified,
      changeFrequency: "monthly",
      priority: 0.7,
    },
  ];
}
