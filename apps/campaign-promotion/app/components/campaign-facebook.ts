import { after } from "next/server";
import type { Content } from "../../lib/content";
import { syncFacebook, websiteFacebookFeed } from "../../lib/facebook";
import type { State } from "../../lib/store";

export async function campaignFacebook(content: Content, state: State, preview = false) {
  const feed = await websiteFacebookFeed(content, state, content.about.campaign ? 20 : 6);
  if (!preview && feed.connected && (content.about.campaign || process.env.VERCEL_ENV === "preview")) {
    after(async () => { await syncFacebook(); });
  }
  return feed;
}
