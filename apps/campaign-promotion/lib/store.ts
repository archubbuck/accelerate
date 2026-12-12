import { randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import pg from "pg";
import { attachDatabasePool } from "@vercel/functions";
import { configuration } from "./config";
import { contentSchema, mediaUses, publicationContent, publicationIssues, type Content } from "./content";
import { initialContent, seedMedia } from "./fixtures";

export type Role = "owner" | "editor";
export type Account = { username: string; role: Role; stamp: string; passwordHash: string };
export type Asset = {
  id: string; family: string; title: string; description: string; alt: string;
  width: number; height: number; archived: boolean; addedAt: string;
};
export type Revision = { id: string; sequence: number; at: string; by: string; source: string | null; content: Content };
export type Audit = { at: string; by: string; action: string };
export type State = {
  version: number;
  consumedOwnerSetups?: Record<string, number>;
  facebookApp?: { id: string; appId: string; pageId: string; configId?: string; credential: string };
  draftVersion: number;
  draft: Content;
  source: string | null;
  live: string | null;
  revisions: Revision[];
  requests: Record<string, { revision: string; draft: number; expected: string | null }>;
  assets: Asset[];
  accounts: Account[];
  audit: Audit[];
};

export class AppError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const schema = `
  CREATE TABLE IF NOT EXISTS website_content_state (
    site_id TEXT PRIMARY KEY, version BIGINT NOT NULL, document TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS website_facebook_oauth (
    site_id TEXT PRIMARY KEY, state_hash TEXT NOT NULL, owner_stamp TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL, consumed BOOLEAN NOT NULL DEFAULT false
  );
  CREATE TABLE IF NOT EXISTS website_facebook_feed (
    site_id TEXT PRIMARY KEY, connection_id UUID NOT NULL, page_id TEXT NOT NULL,
    page_name TEXT NOT NULL, credential TEXT NOT NULL, posts JSONB NOT NULL,
    last_success TIMESTAMPTZ NOT NULL, last_attempt TIMESTAMPTZ NOT NULL,
    sync_id UUID, status TEXT NOT NULL DEFAULT 'connected', settings_id UUID
  );
  ALTER TABLE website_facebook_feed ADD COLUMN IF NOT EXISTS settings_id UUID;
  CREATE TABLE IF NOT EXISTS website_media (
    site_id TEXT NOT NULL, asset_id TEXT NOT NULL, width INTEGER NOT NULL,
    bytes BYTEA NOT NULL, PRIMARY KEY (site_id, asset_id, width)
  );
`;

interface Storage {
  query<Row extends pg.QueryResultRow>(sql: string, values: unknown[]): Promise<pg.QueryResult<Row>>;
  load(site: string): Promise<State | undefined>;
  initialize(site: string, state: State): Promise<void>;
  replace(site: string, expected: number, state: State): Promise<boolean>;
  putMedia(site: string, id: string, width: number, bytes: Buffer): Promise<void>;
  readMedia(site: string, id: string, width: number): Promise<Buffer | undefined>;
  discardMedia(site: string, id: string): Promise<void>;
}

function postgresStorage(url: string): Storage {
  const pool = new pg.Pool({ connectionString: url, max: 4, connectionTimeoutMillis: 5000 });
  if (process.env.VERCEL === "1") attachDatabasePool(pool);

  let ready: Promise<void> | undefined;
  async function initializeSchema() {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(44832391)");
      await client.query(schema);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async function query<Row extends pg.QueryResultRow>(sql: string, values: unknown[]) {
    ready ??= initializeSchema().catch((error) => {
      ready = undefined;
      throw error;
    });
    await ready;
    return pool.query<Row>(sql, values);
  }
  return {
    query,
    async load(site) {
      const { rows } = await query("SELECT document FROM website_content_state WHERE site_id = $1", [site]);
      return rows[0] ? JSON.parse(rows[0].document) as State : undefined;
    },
    async initialize(site, state) {
      await query("INSERT INTO website_content_state VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [site, state.version, JSON.stringify(state)]);
    },
    async replace(site, expected, state) {
      const result = await query("UPDATE website_content_state SET version = $1, document = $2 WHERE site_id = $3 AND version = $4",
        [state.version, JSON.stringify(state), site, expected]);
      return result.rowCount === 1;
    },
    async putMedia(site, id, width, bytes) {
      await query("INSERT INTO website_media VALUES ($1, $2, $3, $4)", [site, id, width, bytes]);
    },
    async readMedia(site, id, width) {
      return (await query("SELECT bytes FROM website_media WHERE site_id = $1 AND asset_id = $2 AND width = $3", [site, id, width])).rows[0]?.bytes;
    },
    async discardMedia(site, id) {
      await query("DELETE FROM website_media WHERE site_id = $1 AND asset_id = $2", [site, id]);
    },
  };
}

const instances = globalThis as typeof globalThis & { campaignPromotionStore?: Storage };
export function storage() {
  if (!instances.campaignPromotionStore) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("Set DATABASE_URL to a PostgreSQL connection string.");
    instances.campaignPromotionStore = postgresStorage(url);
  }
  return instances.campaignPromotionStore;
}

export function passwordHash(password: string, salt: string = randomUUID()) {
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

export function passwordMatches(password: string, expected: string) {
  const [salt] = expected.split(":");
  const digest = Buffer.from(passwordHash(password, salt));
  const original = Buffer.from(expected);
  return digest.length === original.length && timingSafeEqual(digest, original);
}

export async function readState(): Promise<State> {
  const { site, owner, password, preset } = configuration();
  const db = storage();
  const existing = await db.load(site);
  if (existing) return existing;
  const draft = contentSchema.parse(initialContent(preset));
  const at = new Date().toISOString();
  const first: Revision = { id: randomUUID(), sequence: 1, at, by: owner, source: null, content: publicationContent(draft) };
  const live = preset === "blank" ? null : first.id;
  await db.initialize(site, {
    version: 0, draftVersion: 0, draft, source: live, live, revisions: live ? [first] : [], requests: {},
    accounts: [{ username: owner, role: "owner", stamp: randomUUID(), passwordHash: passwordHash(password) }],
    assets: seedMedia.filter((entry) => entry.id.startsWith(preset + "-")).map((entry) => ({
      ...entry, family: entry.id, description: "Demo media", addedAt: at, archived: false,
    })),
    audit: [{ at, by: owner, action: "Initialized website" }],
  });
  const state = await db.load(site);
  if (!state) throw new Error("Could not initialize content storage.");
  return state;
}

export function published(state: State) {
  return state.revisions.find((revision) => revision.id === state.live);
}

export async function change<T>(
  actor: Pick<Account, "username" | "stamp">,
  action: string,
  callback: (state: State, member: Account) => T,
  replayKey?: string,
) {
  const { site } = configuration();
  for (let retry = 0; retry < 8; retry++) {
    const state = await readState();
    const member = state.accounts.find((account) => account.username === actor.username && account.stamp === actor.stamp);
    if (!member) throw new AppError(401, "Sign in again.");
    const expected = state.version;
    const replay = replayKey !== undefined && Object.hasOwn(state.requests, replayKey);
    const value = callback(state, member);
    if (replay) return { state, value };
    state.version++;
    state.audit.unshift({ at: new Date().toISOString(), by: actor.username, action });
    state.audit = state.audit.slice(0, 100);
    if (await storage().replace(site, expected, state)) return { state, value };
  }
  throw new AppError(409, "The workspace is busy. Try again.");
}

export function sameDraft(state: State, expected: number) {
  if (state.draftVersion !== expected) throw new AppError(409, "A newer draft was saved. Reload before continuing.");
}

export function assertMedia(state: State, content: Content, allowArchived = false) {
  for (const { id } of mediaUses(content)) {
    if (!state.assets.some((asset) => asset.id === id && (allowArchived || !asset.archived))) {
      throw new AppError(422, "Select an available media asset for every media field.");
    }
  }
}

export function requireOwner(account: Pick<Account, "role">) {
  if (account.role !== "owner") throw new AppError(403, "This action requires an owner.");
}

export function publish(state: State, actor: Account, key: string, draftVersion: number, expected: string | null) {
  requireOwner(actor);
  const receipt = Object.hasOwn(state.requests, key) ? state.requests[key] : undefined;
  if (receipt) {
    if (receipt.draft !== draftVersion || receipt.expected !== expected) {
      throw new AppError(409, "This publish request was already used with different content.");
    }
    return receipt.revision;
  }
  sameDraft(state, draftVersion);
  if (state.live !== expected) throw new AppError(409, "The live revision changed. Reload and review the draft.");
  const content = publicationContent(contentSchema.parse(state.draft));
  const problems = publicationIssues(content, configuration().origin);
  if (problems.length) throw new AppError(422, problems.join(" "));
  assertMedia(state, content);
  const at = new Date().toISOString();
  const revision: Revision = {
    id: randomUUID(), sequence: (state.revisions[0]?.sequence ?? 0) + 1,
    at, by: actor.username, source: state.source, content,
  };
  state.revisions.unshift(revision);
  const cutoff = Date.now() - 90 * 86400 * 1000;
  state.revisions = state.revisions.filter((item, index) => index < 30 || Date.parse(item.at) >= cutoff);
  const retained = new Set(state.revisions.map(({ id }) => id));
  state.requests = Object.fromEntries(Object.entries(state.requests).filter(([, value]) => retained.has(value.revision)));
  state.requests[key] = { revision: revision.id, draft: draftVersion, expected };
  state.live = revision.id;
  state.source = revision.id;
  return revision.id;
}

export function restore(state: State, actor: Account, id: string, expected: number) {
  requireOwner(actor);
  sameDraft(state, expected);
  const revision = state.revisions.find((item) => item.id === id);
  if (!revision) throw new AppError(404, "Revision not found.");
  state.draft = structuredClone(revision.content);
  const ids = new Set(mediaUses(state.draft).map(({ id }) => id));
  for (const asset of state.assets) if (ids.has(asset.id)) asset.archived = false;
  state.draftVersion++;
  state.source = id;
}

export function workspace(state: State, role: Role) {
  return {
    draft: state.draft,
    draftVersion: state.draftVersion,
    live: state.live,
    assets: state.assets,
    revisions: state.revisions.map(({ id, sequence, at, by, source }) => ({ id, sequence, at, by, source })),
    accounts: role === "owner" ? state.accounts.map(({ username, role }) => ({ username, role })) : [],
    audit: role === "owner" ? state.audit.slice(0, 15) : [],
  };
}
export type Workspace = ReturnType<typeof workspace>;
