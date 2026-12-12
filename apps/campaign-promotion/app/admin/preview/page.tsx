import { redirect } from "next/navigation";
import { currentAccount } from "../../../lib/auth";
import { publicationContent } from "../../../lib/content";
import { facebookPosts } from "../../../lib/facebook";
import { readState } from "../../../lib/store";
import { Website } from "../../components/website";

export const dynamic = "force-dynamic";
export const metadata = { title: "Draft preview", robots: { index: false, follow: false } };

export default async function Preview() {
  if (!(await currentAccount())) redirect("/admin/login");
  const content = publicationContent((await readState()).draft);
  return <Website content={content} facebook={await facebookPosts(content, content.about.campaign ? 20 : 6)} preview />;
}
