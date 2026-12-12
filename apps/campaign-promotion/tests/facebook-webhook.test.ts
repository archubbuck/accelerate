import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { GET, POST } from "../app/api/facebook/webhook/route";

test("Facebook webhook proves its challenge and rejects unauthenticated events", async (t) => {
  const url = "http://localhost:3000/api/facebook/webhook";
  const config = {
    FACEBOOK_APP_ID: "1",
    FACEBOOK_APP_SECRET: "test-app-secret",
    FACEBOOK_TEST_PAGE_ID: "2",
    FACEBOOK_TOKEN_KEY: "1".repeat(64),
    FACEBOOK_LOGIN_CONFIG_ID: "",
    FACEBOOK_WEBHOOK_VERIFY_TOKEN: "a".repeat(32),
  };
  for (const [key, value] of Object.entries(config)) {
    const original = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (original === undefined) delete process.env[key];
      else process.env[key] = original;
    });
  }
  const challenge = new URL(url);
  challenge.searchParams.set("hub.mode", "subscribe");
  challenge.searchParams.set("hub.challenge", "19877234");
  challenge.searchParams.set("hub.verify_token", config.FACEBOOK_WEBHOOK_VERIFY_TOKEN);
  assert.equal(await (await GET(new Request(challenge))).text(), "19877234");
  challenge.searchParams.set("hub.verify_token", "b".repeat(32));
  assert.equal((await GET(new Request(challenge))).status, 403);

  const body = JSON.stringify({ object: "page", entry: [{ id: "other-page", changes: [{ field: "feed" }] }] });
  const signature = createHmac("sha256", config.FACEBOOK_APP_SECRET).update(body).digest("hex");
  const request = (value: string) => new Request(url, {
    method: "POST", body: value, headers: { "X-Hub-Signature-256": `sha256=${signature}` },
  });
  assert.equal((await POST(request(body + " "))).status, 401);
  assert.equal((await POST(request(body))).status, 200);
});
