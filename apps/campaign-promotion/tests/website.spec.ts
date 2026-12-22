import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const origin = "http://localhost:4060";
const alder = "http://localhost:4061";

async function login(page: Page, user = "owner", password = "local-demo-owner") {
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Campaign Promotion" })).toBeVisible();
  await page.getByLabel("Username").fill(user);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).press("Enter");
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
}

test("the two sites share public structure and support navigation at all six widths", async ({ page, browser }) => {
  const sections = (target: Page) => target.locator("[data-section]").evaluateAll(
    (elements) => elements.map((element) => element.getAttribute("data-section")),
  );
  await page.goto("/");
  const order = await sections(page);
  expect(order).toEqual(["social", "about", "topics"]);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("A stronger waterfront, together");
  await page.goto(alder);
  expect(await sections(page)).toEqual(order);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Keep the trails open for everyone");
  await expect(page.getByRole("article")).toHaveCount(2);

  for (const [width, height] of [[1440, 900], [1280, 800], [1180, 820], [820, 1180], [390, 844], [320, 568]]) {
    const mobile = width < 480;
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile, reducedMotion: "reduce" });
    const current = await context.newPage();
    await current.goto(origin);
    expect(await current.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const portrait = await current.locator(".portrait-slot").boundingBox();
    expect(portrait!.x + portrait!.width).toBeLessThanOrEqual(width);
    if (width < 992) {
      const menu = current.getByRole("button", { name: "Open menu" });
      if (mobile) await menu.tap(); else await menu.click();
      await expect(current.getByRole("link", { name: "Home", exact: true })).toBeVisible();
      await current.keyboard.press("Escape");
      await expect(menu).toBeFocused();
    }
    await current.getByRole("tab", { name: "Public access" }).focus();
    await current.keyboard.press("ArrowRight");
    await expect(current.getByRole("tabpanel", { name: "Local business" })).toBeVisible();
    await context.close();
  }
});

test("owners save, preview, publish and restore with private media isolation", async ({ page, request }) => {
  expect((await request.get("/api/workspace")).status()).toBe(401);
  expect((await request.get("/admin/preview", { maxRedirects: 0 })).headers().location).toBe("/admin/login");
  await login(page);
  await page.getByRole("button", { name: "Media", exact: true }).click();
  await page.getByRole("button", { name: "Upload image" }).click();
  await page.getByLabel("Image", { exact: true }).setInputFiles({
    name: "portrait.webp", mimeType: "image/webp", buffer: readFileSync("public/fixtures/harborfield-mark.webp"),
  });
  await page.getByLabel("Media title").fill("Test portrait");
  await page.getByLabel("Default alternative text").fill("An illustrated lighthouse");
  await page.getByRole("button", { name: "Save image" }).click();
  await expect(page.getByRole("rowheader", { name: /Test portrait/ })).toBeVisible();
  const mediaUrl = await page.getByRole("row", { name: /Test portrait/ }).locator("img").getAttribute("src");
  expect((await request.get(mediaUrl!)).status()).toBe(404);
  expect((await page.request.get(mediaUrl!)).status()).toBe(200);
  await page.getByRole("button", { name: "About", exact: true }).click();
  await page.getByLabel("About heading").fill("New waterfront story");
  await page.getByLabel("Choose portrait").selectOption({ label: "Test portrait" });
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("status")).toHaveText("Draft saved.");
  expect(await (await request.get("/")).text()).not.toContain("New waterfront story");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.frameLocator("iframe").getByRole("heading", { name: "New waterfront story" })).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Publishing", exact: true }).click();
  await publish(page);
  expect(await (await request.get("/")).text()).toContain("New waterfront story");
  expect((await request.get(mediaUrl!)).status()).toBe(200);
  expect((await request.get(`${alder}${mediaUrl}`)).status()).toBe(404);
  await page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "1", exact: true }) })
    .getByRole("button", { name: "Restore to draft" }).click();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Restored to draft");
  await publish(page);
  expect(await (await request.get("/")).text()).toContain("A stronger waterfront, together");
});

async function publish(page: Page) {
  await page.getByRole("button", { name: "Publish draft" }).click();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Published. The live site is up to date.");
}

test("editors cannot publish, overwrite concurrent changes, or retain revoked access", async ({ page, browser }) => {
  await login(page);
  const owner = await (await page.request.get("/api/workspace")).json();
  const write = (data: unknown, client = page.request, requestOrigin = origin) =>
    client.post("/api/workspace", { headers: { Origin: requestOrigin }, data });
  expect((await write({ type: "save", expected: owner.draftVersion, content: owner.draft }, page.request, "https://example.org")).status()).toBe(403);
  const password = "local-editor-strong-password";
  await page.getByRole("button", { name: "Users", exact: true }).click();
  await page.getByRole("button", { name: "Add editor" }).click();
  await page.getByLabel("Username").fill("content-editor");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create editor" }).click();
  await expect(page.getByRole("rowheader", { name: "content-editor" })).toBeVisible();
  const editor = await browser.newPage({ baseURL: origin });
  await login(editor, "content-editor", password);
  const snapshot = await (await editor.request.get("/api/workspace")).json();
  expect((await write({ type: "publish", expected: snapshot.draftVersion, live: snapshot.live, key: crypto.randomUUID() }, editor.request)).status()).toBe(403);
  expect((await write({ type: "save", expected: snapshot.draftVersion, content: snapshot.draft }, editor.request)).status()).toBe(200);
  expect((await write({ type: "save", expected: owner.draftVersion, content: owner.draft })).status()).toBe(409);
  await page.getByRole("button", { name: "Revoke access" }).click();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Editor access revoked.");
  expect((await editor.request.get("/api/workspace")).status()).toBe(401);
  await editor.close();
});

test("Alder Trails manages its own topic order and metadata", async ({ browser, request }) => {
  const second = await browser.newPage({ baseURL: alder });
  await login(second);
  await second.getByRole("button", { name: "Topics", exact: true }).click();
  await second.getByRole("button", { name: "Add record" }).click();
  await second.getByLabel("Tab label").fill("Seasonal work");
  await second.getByRole("button", { name: "Add paragraph" }).click();
  await second.getByLabel("Paragraph 1").fill("Seasonal maintenance keeps signed routes open.");
  await second.getByRole("button", { name: "Apply to draft" }).click();
  const move = second.getByRole("button", { name: "Move Seasonal work up" });
  for (let index = 0; index < 5; index++) await move.click();
  await second.getByRole("button", { name: "SEO", exact: true }).click();
  await second.getByRole("group", { name: "Home overrides" }).getByLabel("Page title").fill("Alder Trails | Seasonal work");
  await second.getByRole("button", { name: "Save draft" }).click();
  await expect(second.getByRole("status")).toHaveText("Draft saved.");
  await second.getByRole("button", { name: "Publishing", exact: true }).click();
  await publish(second);
  await second.goto("/");
  await expect(second).toHaveTitle("Alder Trails | Seasonal work");
  await expect(second.getByRole("tab", { name: "Seasonal work", selected: true })).toBeVisible();
  expect(await (await request.get("/")).text()).not.toContain("Seasonal work");
  await second.close();
});
