import assert from "node:assert/strict";
import { test } from "node:test";
import { campaignUpdates, issueAnchor } from "../lib/campaign-content";
import { publicationContent } from "../lib/content";
import { initialContent } from "../lib/fixtures";

test("campaign archive sorts dates and shows one copy of a featured post", () => {
  const draft = initialContent("sydnie");
  const post = { id: "00000000-0000-4000-8000-000000000099", status: "included" as const,
    author: "Campaign", date: "2026-12-09", caption: "Featured", url: "https://www.facebook.com/post/1", avatar: null, photo: null };
  draft.socialStrip.posts = [post, { ...post, id: "00000000-0000-4000-8000-000000000098",
    date: "2026-12-11", url: "https://www.facebook.com/post/2", caption: "Newest" }];
  draft.socialStrip.featuredPostId = post.id;
  const imported = { ...post, id: "fb-1", date: "2026-12-09T19:05:00.000Z", caption: "Duplicate" };
  const other = { ...imported, id: "fb-3", date: "2026-12-10T19:05:00.000Z", url: "https://www.facebook.com/post/3", caption: "Another" };
  const updates = campaignUpdates(publicationContent(draft).socialStrip, [imported, other]);
  assert.equal(updates.featured?.caption, "Featured");
  assert.deepEqual(updates.all.map(({ caption }) => caption), ["Newest", "Another", "Featured"]);
  assert.deepEqual(updates.recent.map(({ caption }) => caption), ["Newest", "Another"]);
  const topic = draft.topics.items[0];
  assert.equal(issueAnchor(topic.id), issueAnchor({ ...topic, label: "Renamed" }.id));
});
