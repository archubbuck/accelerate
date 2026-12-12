import type { FacebookPost } from "./facebook";

export function issueAnchor(id: string) {
  return `issue-${id}`;
}

export function campaignUpdates(facebook: FacebookPost[]) {
  const updates = new Map(facebook.map((post) => [post.url, post]));
  const all = [...updates.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  return { all, latest: all[0], recent: all.slice(1, 3) };
}
