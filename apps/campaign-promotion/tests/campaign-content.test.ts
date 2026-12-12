import assert from "node:assert/strict";
import { test } from "node:test";
import { campaignUpdates, issueAnchor } from "../lib/campaign-content";
import { initialContent } from "../lib/fixtures";

test("campaign updates show the latest distinct Page posts and retain stable issue links", () => {
  const post = { id: "fb-1", author: "Campaign", date: "2026-12-09T19:05:00.000Z",
    caption: "Earlier", url: "https://www.facebook.com/post/1" };
  const latest = { ...post, id: "fb-2", date: "2026-12-11T19:05:00.000Z",
    url: "https://www.facebook.com/post/2", caption: "Newest" };
  const updates = campaignUpdates([post, latest, post]);
  assert.equal(updates.latest?.caption, "Newest");
  assert.deepEqual(updates.all.map(({ caption }) => caption), ["Newest", "Earlier"]);
  assert.deepEqual(updates.recent.map(({ caption }) => caption), ["Earlier"]);
  const topic = initialContent("sydnie").topics.items[0];
  assert.equal(issueAnchor(topic.id), issueAnchor({ ...topic, label: "Renamed" }.id));
});
