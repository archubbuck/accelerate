import type { MetadataRoute } from "next";
import { configuration } from "../lib/config";
import { published, readState } from "../lib/store";

export const dynamic = "force-dynamic";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const live = published(await readState());
  const index = live && (live.content.seo.home.index ?? live.content.seo.defaults.index);
  return {
    rules: { userAgent: "*", disallow: ["/admin/", "/admin", "/api/"] },
    sitemap: index ? `${configuration().origin}/sitemap.xml` : undefined,
  };
}
