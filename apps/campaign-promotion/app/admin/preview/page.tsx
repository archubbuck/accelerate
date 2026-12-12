import { redirect } from "next/navigation";
import { currentAccount } from "../../../lib/auth";
import { publicationContent } from "../../../lib/content";
import { readState } from "../../../lib/store";
import { Website } from "../../components/website";

export const dynamic = "force-dynamic";
export const metadata = { title: "Draft preview", robots: { index: false, follow: false } };

export default async function Preview() {
  if (!(await currentAccount())) redirect("/admin/login");
  return <Website content={publicationContent((await readState()).draft)} preview />;
}
