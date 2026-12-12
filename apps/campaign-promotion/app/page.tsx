import { after } from "next/server";
import type { Metadata } from "next";
import { facebookPosts, syncFacebook } from "../lib/facebook";
import { configuration } from "../lib/config";
import { mediaPath } from "../lib/media-path";
import { published, readState } from "../lib/store";
import { Website } from "./components/website";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const revision = published(await readState());
  if (!revision) return { title: "Website setup", robots: { index: false, follow: false } };
  const { identity, seo } = revision.content;
  const { defaults, home } = seo;
  const origin = configuration().origin;
  const title = home.title || defaults.title || identity.name;
  const description = home.description || defaults.description || identity.description;
  const shareTitle = home.shareTitle || defaults.shareTitle || title;
  const shareDescription = home.shareDescription || defaults.shareDescription || description;
  const canonical = home.canonical || defaults.canonical || `${origin}/`;
  const image = home.image || defaults.image || identity.shareImage;
  const images = image ? [{ url: new URL(mediaPath(image.id), origin).href, alt: image.alt }] : undefined;
  const index = home.index ?? defaults.index ?? false;
  return {
    title, description, alternates: { canonical },
    icons: identity.favicon ? [{ url: mediaPath(identity.favicon.id, 320) }] : undefined,
    openGraph: { title: shareTitle, description: shareDescription, url: canonical, type: "website", siteName: identity.name, images },
    twitter: { card: image ? "summary_large_image" : "summary", title: shareTitle, description: shareDescription, images },
    robots: { index, follow: index },
  };
}

export default async function Home() {
  const live = published(await readState());
  if (!live) return <main className="site-container" style={{ paddingBlock: 80 }}>
    <h1>Website setup</h1><p>This website will be available after its first publication.</p><a href="/admin">Open content workspace</a>
  </main>;
  const facebook = await facebookPosts(live.content);
  if (process.env.VERCEL_ENV === "preview" && live.content.socialStrip.facebookConnection) {
    after(async () => { await syncFacebook(); });
  }
  return <Website content={live.content} facebook={facebook} />;
}
