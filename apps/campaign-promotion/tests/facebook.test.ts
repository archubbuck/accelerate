import assert from "node:assert/strict";
import test from "node:test";
import { facebookPost } from "../lib/facebook";

const published = {
  id: "123_456",
  created_time: "2026-12-01T15:00:00+0000",
  permalink_url: "https://www.facebook.com/testpage/posts/456",
};

test("normalizes a text post and falls back to the original link for media posts", () => {
  assert.deepEqual(facebookPost({ ...published, message: "  Latest update  " }, "Test Page", 0), {
    id: "123_456", author: "Test Page", date: "2026-12-01T15:00:00.000Z",
    caption: "Latest update", url: published.permalink_url,
  });
  assert.equal(facebookPost(published, "Test Page", 0)?.caption, "View this update on Facebook.");
});

test("excludes old posts and rejects malformed or non-Facebook permalinks", () => {
  assert.equal(facebookPost(published, "Test Page", Date.parse("2026-12-02")), null);
  for (const permalink_url of ["https://facebook.com.example.test/posts/456", "javascript:alert(1)",
    "https://name:password@facebook.com/posts/456", "http://facebook.com/posts/456"]) {
    assert.equal(facebookPost({ ...published, permalink_url }, "Test Page", 0), null);
  }
});
