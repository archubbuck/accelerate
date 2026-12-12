import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CampaignIssues } from "../components/website";
import { published, readState } from "../../lib/store";
import { configuration } from "../../lib/config";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const content = published(await readState())?.content;
  const index = content?.seo.home.index ?? content?.seo.defaults.index ?? false;
  return { title: `Issues | ${content?.identity.name || "Campaign"}`,
    alternates: { canonical: `${configuration().origin}/issues` }, robots: { index, follow: index } };
}

export default async function IssuesPage() {
  const content = published(await readState())?.content;
  if (!content?.about.campaign) notFound();
  return <CampaignIssues content={content} />;
}
