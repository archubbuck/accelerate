import { createHash } from "node:crypto";
import * as z from "zod/v4";

const mime = z.enum(["image/png", "font/woff2"]);
const maxAssetBytes = 16 * 1024;
const signatures = {
  "image/png": Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  "font/woff2": Buffer.from("wOF2"),
};

export const adopterAssetSchema = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/),
  mime,
  license: z.string().trim().min(1).max(128),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  base64: z.string().max(Math.ceil(maxAssetBytes / 3) * 4).regex(/^[A-Za-z0-9+/]+={0,2}$/),
});

type Asset = z.infer<typeof adopterAssetSchema>;

export function loadAssets(definitions: readonly unknown[]) {
  const assets = new Map<string, Asset>();
  for (const asset of z.array(adopterAssetSchema).max(8).parse(definitions)) {
    const bytes = Buffer.from(asset.base64, "base64");
    if (assets.has(asset.id) || ["theme", "disclosure"].includes(asset.id)) throw new Error("Duplicate or reserved asset ID.");
    if (bytes.length > maxAssetBytes || bytes.toString("base64") !== asset.base64 ||
        !bytes.subarray(0, signatures[asset.mime].length).equals(signatures[asset.mime]) ||
        createHash("sha256").update(bytes).digest("hex") !== asset.sha256) throw new Error("Invalid approved asset format or integrity.");
    if (asset.mime === "image/png") {
      if (bytes.length < 33 || bytes.toString("ascii", 12, 16) !== "IHDR" ||
          ![bytes.readUInt32BE(16), bytes.readUInt32BE(20)].every((size) => size > 0 && size <= 1024)) {
        throw new Error("Approved PNG must have an IHDR and dimensions within 1024 × 1024.");
      }
    } else if (bytes.length < 48 || bytes.readUInt32BE(8) !== bytes.length || bytes.readUInt32BE(16) > 256 * 1024) {
      throw new Error("Approved WOFF2 has invalid or oversized header lengths.");
    }
    assets.set(asset.id, asset);
  }
  return assets;
}

export type AdopterAsset = Asset;
export const dataUri = (asset: Asset) => "data:" + asset.mime + ";base64," + asset.base64;
export const fontFamily = "AccelerateProfileFont";
