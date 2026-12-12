import { presets, type Preset } from "./fixtures";

export function configuration() {
  const deploymentHost = process.env.VERCEL_ENV === "production"
    ? process.env.VERCEL_PROJECT_PRODUCTION_URL
    : process.env.VERCEL_BRANCH_URL ?? process.env.VERCEL_URL;
  const fallback = deploymentHost ? `https://${deploymentHost}` : "http://localhost:3000";
  const origin = new URL(process.env.SITE_URL || fallback).origin;
  const site = process.env.SITE_ID ?? "harborfield";
  const preset = process.env.SITE_PRESET ?? "harborfield";
  if (!/^[a-z0-9][a-z0-9-]{0,48}$/.test(site)) throw new Error("Invalid SITE_ID.");
  if (!presets.includes(preset as Preset)) throw new Error("Invalid SITE_PRESET.");
  const local = process.env.VERCEL !== "1" && ["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname);
  const secret = process.env.CONTENT_SESSION_SECRET;
  if (!local && (new URL(origin).protocol !== "https:" || !secret || secret.length < 32 || !process.env.DATABASE_URL)) {
    throw new Error("A hosted instance requires HTTPS, PostgreSQL and a session secret of at least 32 characters.");
  }
  if (!local && (!process.env.CONTENT_OWNER_PASSWORD || process.env.CONTENT_OWNER_PASSWORD.length < 16)) {
    throw new Error("A hosted instance requires a strong bootstrap password.");
  }
  return {
    origin, site, preset: preset as Preset, local,
    secret: secret ?? "local-only-campaign-promotion-demo-key",
    owner: (process.env.CONTENT_OWNER ?? "owner").toLowerCase(),
    password: process.env.CONTENT_OWNER_PASSWORD ?? "local-demo-owner",
  };
}
