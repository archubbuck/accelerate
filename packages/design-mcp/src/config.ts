import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { timingSafeEqual } from "node:crypto";
import * as z from "zod/v4";
import { Catalog, digest } from "./catalog.js";

export const maxRequestBytes = 192 * 1024;

export function readBounded(path: string, limit: number) {
  const descriptor = openSync(path, "r");
  try {
    const file = fstatSync(descriptor);
    if (!file.isFile() || file.size > limit) throw new Error("Expected a regular file within the configured byte limit.");
    const buffer = Buffer.alloc(limit + 1);
    let bytes = 0;
    while (bytes < buffer.length) {
      const count = readSync(descriptor, buffer, bytes, buffer.length - bytes, null);
      if (!count) break;
      bytes += count;
    }
    if (bytes > limit) throw new Error("File exceeds the configured byte limit.");
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, bytes));
  } finally {
    closeSync(descriptor);
  }
}

const parseFile = (path: string) => JSON.parse(readBounded(path, 64 * 1024)) as unknown;

export function loadCatalog(env: NodeJS.ProcessEnv) {
  const definitions = env.ACCELERATE_MCP_PROFILES_FILE;
  const assets = env.ACCELERATE_MCP_ASSETS_FILE;
  return new Catalog(
    definitions ? z.array(z.unknown()).max(32).parse(parseFile(definitions)) : [],
    assets ? z.array(z.unknown()).max(8).parse(JSON.parse(readBounded(assets, maxRequestBytes))) : [],
  );
}

const credentialSchema = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  profiles: z.array(z.string().regex(/^[a-z][a-z0-9-]{0,63}@\d+\.\d+\.\d+$/).max(130)).max(32),
});

export function readCredentials(path: string, catalog: Catalog) {
  const credentials = z.array(credentialSchema).min(1).max(32).parse(parseFile(path));
  if (new Set(credentials.map(({ id }) => id)).size !== credentials.length ||
      new Set(credentials.map(({ sha256 }) => sha256)).size !== credentials.length) throw new Error("Duplicate credential ID or digest.");
  const available = new Set(catalog.list("local").map(({ id, version }) => id + "@" + version));
  for (const credential of credentials) {
    if (credential.profiles.some((key) => !available.has(key))) throw new Error("Credential grants an unknown profile version.");
  }
  return credentials.map(({ id, sha256, profiles }) =>
    ({ id, hash: Buffer.from(sha256, "hex"), profileKeys: new Set(profiles) }));
}
export type Credentials = ReturnType<typeof readCredentials>;

export function authenticate(authorization: string | undefined, credentials: Credentials) {
  const token = authorization?.match(/^Bearer ([A-Za-z0-9_-]{43,128})$/i)?.[1];
  if (!token) return undefined;
  const hash = Buffer.from(digest(token), "hex");
  let principal: Credentials[number] | undefined;
  for (const candidate of credentials) {
    if (timingSafeEqual(hash, candidate.hash)) principal = candidate;
  }
  return principal;
}

export function integer(raw: string | undefined, fallback: number, min: number, max: number) {
  return raw === undefined ? fallback : z.coerce.number().int().min(min).max(max).parse(raw);
}
