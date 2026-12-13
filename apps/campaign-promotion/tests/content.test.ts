import assert from "node:assert/strict";
import { test } from "node:test";
import { contentSchema, publicationContent, publicationIssues } from "../lib/content";
import { initialContent } from "../lib/fixtures";
import { publish, restore, type Account, type State } from "../lib/store";

const owner: Account = { username: "owner", stamp: "fixture", passwordHash: "unused", role: "owner" };

function state(): State {
  const draft = initialContent("harborfield");
  return {
    draft, version: 0, draftVersion: 0, live: null, source: null, requests: {}, revisions: [], accounts: [owner], audit: [],
    assets: [draft.about.portrait!, draft.identity.logo!].map(({ id, alt }) => ({
      id, family: id, title: id, description: "", alt, width: 900, height: 1270, archived: false, addedAt: "",
    })),
  };
}

test("fixture sites validate independently and blank setup requires content", () => {
  for (const preset of ["harborfield", "alder-trails", "sydnie"] as const) {
    const content = contentSchema.parse(initialContent(preset));
    assert.deepEqual(publicationIssues(publicationContent(content), "http://localhost:3000"), []);
  }
  assert.ok(publicationIssues(initialContent("blank"), "http://localhost:3000").length >= 3);
});

test("rejects unsafe destinations, credentials and foreign canonical domains", () => {
  const content = initialContent("harborfield");
  content.header.primary!.destination = { kind: "external", url: "javascript:alert(1)" };
  assert.equal(contentSchema.safeParse(content).success, false);
  content.header.primary!.destination = { kind: "external", url: "https://user:pass@example.org" };
  assert.equal(contentSchema.safeParse(content).success, false);
  content.seo.home.canonical = "https://unknown.example";
  assert.match(publicationIssues(content, "http://localhost:3000").join(" "), /canonical/);
});

test("publication filters unpublished records and keeps the draft untouched", () => {
  const draft = initialContent("alder-trails");
  draft.topics.items[0].status = "draft";
  draft.socialStrip.posts[1].status = "archived";
  const live = publicationContent(draft);
  assert.equal(live.topics.items.length, 4);
  assert.equal(live.socialStrip.posts.length, 1);
  assert.equal(draft.topics.items.length, 5);
});

test("version checks, idempotency, role enforcement and revision restore", () => {
  const workspace = state();
  const first = publish(workspace, owner, "first", 0, null);
  assert.equal(publish(workspace, owner, "first", 0, null), first);
  assert.throws(() => publish(workspace, owner, "first", 1, null), /already used/);
  assert.throws(() => publish(workspace, { ...owner, role: "editor" }, "second", 0, first), /owner/);
  assert.throws(() => publish(workspace, owner, "second", 0, null), /live revision changed/);
  workspace.draft.about.heading = "Updated message";
  workspace.draftVersion++;
  const second = publish(workspace, owner, "second", 1, first);
  restore(workspace, owner, first, 1);
  assert.equal(workspace.live, second);
  assert.equal(workspace.draft.about.heading, workspace.revisions[1].content.about.heading);
  assert.equal(workspace.draftVersion, 2);
  assert.throws(() => restore(workspace, owner, first, 1), /newer draft/);
});

test("a blank external action URL can be published without weakening navigation validation", () => {
  const content = initialContent("sydnie");
  content.header.primary!.destination = { kind: "external", url: "   " };
  const parsed = contentSchema.parse(content);
  assert.deepEqual(parsed.header.primary?.destination, { kind: "external", url: "" });
  assert.deepEqual(publicationIssues(publicationContent(parsed), "https://example.org"), []);
  content.header.home.destination = { kind: "external", url: "" };
  assert.equal(contentSchema.safeParse(content).success, false);
});

test("the community story keeps draft media private until the story is included", () => {
  const draft = initialContent("sydnie");
  const photo = { id: "community-photo", alt: "Community volunteers", x: .5, y: .5 };
  draft.about.campaign!.community = { headline: "Local event", story: " ", linkLabel: "", linkUrl: "/issues#education", photo };
  assert.ok(contentSchema.safeParse(draft).success);
  assert.equal(publicationContent(draft).about.campaign?.community, undefined);
  assert.equal(draft.about.campaign!.community.photo, photo);
  draft.about.campaign!.community.story = "Neighbors worked together.";
  assert.deepEqual(publicationContent(draft).about.campaign?.community, draft.about.campaign!.community);
  draft.about.campaign!.community.linkUrl = "//example.org";
  assert.equal(contentSchema.safeParse(draft).success, false);
});
