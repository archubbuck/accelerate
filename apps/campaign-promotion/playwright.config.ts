import { defineConfig } from "@playwright/test";

const harborfield = process.env.WEBSITE_TEST_HARBORFIELD_DB;
const alder = process.env.WEBSITE_TEST_ALDER_DB;
if (!harborfield || !alder) throw new Error("Set both Campaign Promotion test PostgreSQL connection strings.");
const sites = [["harborfield", 4060, harborfield], ["alder-trails", 4061, alder]] as const;
export default defineConfig({
  testDir: "./tests",
  testMatch: "*.spec.ts",
  workers: 1,
  use: {
    baseURL: "http://localhost:4060",
    launchOptions: { executablePath: process.env.WEBSITE_CHROMIUM },
  },
  webServer: sites.map(([site, port, databaseUrl]) => ({
    command: `npm run start -- --port ${port} --hostname 127.0.0.1`,
    url: `http://localhost:${port}`,
    env: {
      SITE_ID: site,
      SITE_PRESET: site,
      SITE_URL: `http://localhost:${port}`,
      CONTENT_OWNER: "owner",
      CONTENT_OWNER_PASSWORD: "local-demo-owner",
      DATABASE_URL: databaseUrl,
    },
    timeout: 30_000,
  })),
});
