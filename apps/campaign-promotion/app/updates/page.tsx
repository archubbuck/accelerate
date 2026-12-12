import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CampaignArchive } from "../components/website";
import { published, readState } from "../../lib/store";
import { campaignFacebook } from "../components/campaign-facebook";
import { configuration } from "../../lib/config";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const content = published(await readState())?.content;
  const index = content?.seo.home.index ?? content?.seo.defaults.index ?? false;
  return { title: `Updates | ${content?.identity.name || "Campaign"}`,
    alternates: { canonical: `${configuration().origin}/updates` }, robots: { index, follow: index } };
}

export default async function UpdatesPage() {
  const state = await readState();
  const content = published(state)?.content;
  if (!content?.about.campaign) notFound();
  return <CampaignArchive content={content} facebook={await campaignFacebook(content, state)} />;
}
