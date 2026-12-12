import type { Content, MediaUse } from "./content";
import type { FacebookPost } from "./facebook";

export function issueAnchor(id: string) {
  return `issue-${id}`;
}

export type CampaignUpdate = {
  id: string;
  author: string;
  date: string;
  caption: string;
  url: string;
  photo: MediaUse | null;
  source: "Campaign" | "Facebook";
};

export function campaignUpdates(social: Content["socialStrip"], facebook: FacebookPost[]) {
  const manual: CampaignUpdate[] = social.posts.map((post) => ({ ...post, source: "Campaign" }));
  const imported: CampaignUpdate[] = facebook.map((post) => ({ ...post, photo: null, source: "Facebook" }));
  const featured = manual.find(({ id }) => id === social.featuredPostId);
  const updates = new Map<string, CampaignUpdate>();
  for (const post of [...imported, ...manual]) updates.set(post.url, post);
  if (featured) updates.set(featured.url, featured);
  const all = [...updates.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  const lead = (featured && updates.get(featured.url)) ?? all[0];
  return { all, featured: lead, recent: all.filter(({ url }) => url !== lead?.url).slice(0, 2) };
}
