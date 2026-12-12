import type { MetadataRoute } from "next";
import { configuration } from "../lib/config";
import { published, readState } from "../lib/store";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const live = published(await readState());
  if (!live || !(live.content.seo.home.index ?? live.content.seo.defaults.index)) return [];
  const { origin } = configuration();
  const home = { url: live.content.seo.home.canonical || live.content.seo.defaults.canonical || `${origin}/`, lastModified: live.at };
  if (!live.content.about.campaign) return [home];
  return [home, ...["issues", "updates"].map((route) => ({ url: `${origin}/${route}`, lastModified: live.at }))];
}
