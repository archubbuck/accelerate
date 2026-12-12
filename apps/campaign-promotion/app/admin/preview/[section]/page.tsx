import { notFound, redirect } from "next/navigation";
import { currentAccount } from "../../../../lib/auth";
import { publicationContent } from "../../../../lib/content";
import { campaignFacebook } from "../../../components/campaign-facebook";
import { readState } from "../../../../lib/store";
import { CampaignArchive, CampaignIssues } from "../../../components/website";

export const dynamic = "force-dynamic";
export const metadata = { title: "Draft preview", robots: { index: false, follow: false } };

export default async function DraftSection({ params }: { params: Promise<{ section: string }> }) {
  if (!(await currentAccount())) redirect("/admin/login");
  const { section } = await params;
  const state = await readState();
  const content = publicationContent(state.draft);
  if (!content.about.campaign) notFound();
  if (section === "issues") return <CampaignIssues content={content} preview />;
  if (section === "updates") return <CampaignArchive content={content} facebook={await campaignFacebook(content, state, true)} preview />;
  notFound();
}
