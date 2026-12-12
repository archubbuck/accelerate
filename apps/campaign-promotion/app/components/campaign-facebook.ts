import { after } from "next/server";
import type { Content } from "../../lib/content";
import { facebookPosts, syncFacebook } from "../../lib/facebook";

export async function campaignFacebook(content: Content) {
  if (content.socialStrip.facebookConnection && (content.about.campaign || process.env.VERCEL_ENV === "preview")) {
    after(async () => { await syncFacebook(); });
  }
  return facebookPosts(content, content.about.campaign ? 20 : 6);
}
