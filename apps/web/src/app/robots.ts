import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/" }],
    sitemap: "https://kiranojhanp.github.io/yeti/sitemap.xml",
    host: "https://kiranojhanp.github.io",
  };
}
