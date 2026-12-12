import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { configuration } from "./config";
import { type Content } from "./content";
import { AppError, readState, storage, type Account, type State } from "./store";

const version = "v27.0";
const graph = `https://graph.facebook.com/${version}/`;
export const permissions = ["pages_show_list", "pages_read_engagement"];
export const oauthCookie = "campaign_facebook_state";
export const oauthLifetime = 600;

export function facebookWebhookToken() {
  const token = process.env.FACEBOOK_WEBHOOK_VERIFY_TOKEN;
  return token && token.length >= 32 ? token : undefined;
}

const pageSchema = z.object({ id: z.string().regex(/^\d+$/), name: z.string().min(1), access_token: z.string().min(1) });
const envelope = z.object({ data: z.array(z.unknown()), paging: z.object({
  next: z.string().optional(), cursors: z.object({ after: z.string().optional() }).optional(),
}).optional() });
const providerPost = z.object({
  id: z.string().min(1), message: z.string().optional(), created_time: z.string(), permalink_url: z.string(),
});
const tokenResponse = z.object({ access_token: z.string().min(1) });
export type FacebookPost = { id: string; author: string; date: string; caption: string; url: string };
type FeedStatus = "connected" | "retry" | "reconnect";
type Connection = {
  connection_id: string; page_id: string; page_name: string; posts: FacebookPost[];
  last_success: Date; status: FeedStatus;
};

function credentialKey() {
  const key = process.env.FACEBOOK_TOKEN_KEY;
  return key && /^[a-f0-9]{64}$/i.test(key)
    ? Buffer.from(key, "hex")
    : createHmac("sha256", configuration().secret).update("campaign-promotion/facebook").digest();
}

export function facebookAdminSettings(state: State) {
  return {
    pageId: state.facebookApp?.pageId ?? process.env.FACEBOOK_PAGE_ID ?? process.env.FACEBOOK_TEST_PAGE_ID ?? "",
    appId: state.facebookApp?.appId ?? process.env.FACEBOOK_APP_ID ?? "",
    configId: state.facebookApp?.configId ?? process.env.FACEBOOK_LOGIN_CONFIG_ID ?? "",
    redirect: new URL("/api/facebook/callback", configuration().origin).href,
    savedInWorkspace: Boolean(state.facebookApp),
  };
}

export const facebookAppInput = z.object({
  appId: z.string().trim().regex(/^\d{1,32}$/),
  pageId: z.string().trim().regex(/^\d{1,32}$/),
  configId: z.string().trim().regex(/^\d{0,32}$/),
  secret: z.string().trim().max(512),
});

export function saveFacebookApp(state: State, input: z.infer<typeof facebookAppInput>) {
  const { appId, pageId, secret } = input;
  const configId = input.configId || undefined;
  const current = state.facebookApp;
  const scope = `app:${appId}:${pageId}`;
  if (!secret && (!current || current.appId !== appId || current.pageId !== pageId)) {
    throw new AppError(400, "Enter the Meta App Secret to save this Facebook setup.");
  }
  if (!secret && current?.configId === configId) return;
  const credential = secret ? seal(secret, credentialKey(), scope) : current!.credential;
  state.facebookApp = { id: randomUUID(), appId, pageId, configId, credential };
}

export async function facebookSettings(state?: State) {
  const saved = (state ?? (process.env.DATABASE_URL ? await readState() : undefined))?.facebookApp;
  const redirect = new URL("/api/facebook/callback", configuration().origin).href;
  if (saved) {
    const { id, appId, pageId, configId, credential } = saved;
    const key = credentialKey();
    try {
      return { id, appId, pageId, configId, key, redirect, secret: unseal(credential, key, `app:${appId}:${pageId}`) };
    } catch {
      return null;
    }
  }
  const { FACEBOOK_APP_ID, FACEBOOK_APP_SECRET, FACEBOOK_PAGE_ID, FACEBOOK_TEST_PAGE_ID, FACEBOOK_TOKEN_KEY } = process.env;
  const pageId = FACEBOOK_PAGE_ID || FACEBOOK_TEST_PAGE_ID;
  if (!FACEBOOK_APP_ID || !/^\d+$/.test(FACEBOOK_APP_ID) || !FACEBOOK_APP_SECRET
      || !pageId || !/^\d+$/.test(pageId)
      || !FACEBOOK_TOKEN_KEY || !/^[a-f0-9]{64}$/i.test(FACEBOOK_TOKEN_KEY)) return null;
  const configId = process.env.FACEBOOK_LOGIN_CONFIG_ID;
  if (configId && !/^\d+$/.test(configId)) return null;
  return { id: null, appId: FACEBOOK_APP_ID, secret: FACEBOOK_APP_SECRET, pageId, configId,
    key: Buffer.from(FACEBOOK_TOKEN_KEY, "hex"), redirect };
}

type FacebookSettings = NonNullable<Awaited<ReturnType<typeof facebookSettings>>>;

async function requireSettings() {
  const settings = await facebookSettings();
  if (!settings) throw new AppError(503, "Save the Meta app settings in Content admin before connecting Facebook.");
  return settings;
}

function stateHash(state: string, settingsId: string | null) {
  return createHash("sha256").update(settingsId ? `${settingsId}:${state}` : state).digest("hex");
}

export async function startFacebook(owner: Account) {
  const settings = await requireSettings();
  const state = randomBytes(32).toString("hex");
  await storage().query(`
    INSERT INTO website_facebook_oauth (site_id, state_hash, owner_stamp, expires_at)
    VALUES ($1, $2, $3, now() + interval '10 minutes')
    ON CONFLICT (site_id) DO UPDATE SET state_hash = EXCLUDED.state_hash,
      owner_stamp = EXCLUDED.owner_stamp, expires_at = EXCLUDED.expires_at, consumed = false
  `, [configuration().site, stateHash(state, settings.id), owner.stamp]);
  const url = new URL(`https://www.facebook.com/${version}/dialog/oauth`);
  const requestedPermissions = facebookWebhookToken()
    ? [...permissions, "pages_manage_metadata"]
    : permissions;
  url.search = new URLSearchParams({
    client_id: settings.appId, redirect_uri: settings.redirect, state,
    ...(settings.configId ? { config_id: settings.configId } : { scope: requestedPermissions.join(",") }),
    response_type: "code",
  }).toString();
  return { url, state };
}

export async function consumeFacebookState(state: string) {
  const settings = await facebookSettings();
  if (!settings) return undefined;
  const { rows } = await storage().query<{ owner_stamp: string }>(`
    UPDATE website_facebook_oauth SET consumed = true
    WHERE site_id = $1 AND state_hash = $2 AND expires_at > now() AND NOT consumed
    RETURNING owner_stamp
  `, [configuration().site, stateHash(state, settings.id)]);
  return rows[0]?.owner_stamp;
}

export class FacebookError extends Error {
  constructor(
    readonly reconnect: boolean,
    readonly operation: string,
    readonly status: number,
    readonly providerCode?: number,
    readonly providerSubcode?: number,
  ) { super("Facebook request failed."); }
}

async function requestGraph(path: string, params: Record<string, string>, token?: string, method = "GET") {
  const url = new URL(path, graph);
  url.search = new URLSearchParams(params).toString();
  const result = await fetch(url, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000),
  });
  const data: unknown = await result.json();
  const error = z.object({ error: z.object({ code: z.number(), error_subcode: z.number().optional() }) }).safeParse(data);
  if (!result.ok || error.success) {
    const providerError = error.success ? error.data.error : undefined;
    const code = providerError?.code;
    const operation = path.replace(/^\d+/, "page");
    throw new FacebookError(result.status === 401 || (code !== undefined && [10, 190, 200].includes(code)),
      operation, result.status, code, providerError?.error_subcode);
  }
  return data;
}

function appProof(token: string, secret: string) {
  return createHmac("sha256", secret).update(token).digest("hex");
}

function seal(token: string, key: Buffer, page: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(Buffer.from(`${configuration().site}:${page}`));
  const body = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), body]).toString("base64url");
}

function unseal(value: string, key: Buffer, page: string) {
  const body = Buffer.from(value, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key, body.subarray(0, 12));
  decipher.setAAD(Buffer.from(`${configuration().site}:${page}`));
  decipher.setAuthTag(body.subarray(12, 28));
  return Buffer.concat([decipher.update(body.subarray(28)), decipher.final()]).toString("utf8");
}

export function facebookPost(raw: unknown, name: string, since: number): FacebookPost | null {
  const parsed = providerPost.safeParse(raw);
  if (!parsed.success) return null;
  const post = parsed.data;
  const time = Date.parse(post.created_time);
  if (!Number.isFinite(time) || time < since) return null;
  let url: URL;
  try { url = new URL(post.permalink_url); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      (url.hostname !== "facebook.com" && !url.hostname.endsWith(".facebook.com"))) return null;
  return { id: post.id, author: name, date: new Date(time).toISOString(),
    caption: (post.message?.trim() || "View this update on Facebook.").slice(0, 2000), url: url.href };
}

async function fetchPosts(pageId: string, name: string, token: string, settings: FacebookSettings) {
  const proof = appProof(token, settings.secret);
  const page = z.object({ is_published: z.boolean() }).parse(await requestGraph(pageId, {
    fields: "is_published", appsecret_proof: proof,
  }, token));
  if (!page.is_published) return [];
  const since = settings.id ? 0 : Date.now() - 30 * 86400_000;
  const response = envelope.parse(await requestGraph(`${pageId}/published_posts`, {
    fields: "id,message,created_time,permalink_url", limit: "20",
    ...(since ? { since: String(Math.floor(since / 1000)) } : {}), appsecret_proof: proof,
  }, token));
  const posts = new Map<string, FacebookPost>();
  for (const item of response.data) {
    const post = facebookPost(item, name, since);
    if (post) posts.set(post.id, post);
  }
  return [...posts.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20);
}

export async function connectFacebook(code: string, ownerStamp: string, state: string) {
  const settings = await requireSettings();
  const short = tokenResponse.parse(await requestGraph("oauth/access_token", {
    client_id: settings.appId, client_secret: settings.secret, redirect_uri: settings.redirect, code,
  }));
  const long = tokenResponse.parse(await requestGraph("oauth/access_token", {
    client_id: settings.appId, client_secret: settings.secret, grant_type: "fb_exchange_token",
    fb_exchange_token: short.access_token,
  }));
  const proof = appProof(long.access_token, settings.secret);
  let page: z.infer<typeof pageSchema> | undefined;
  let after: string | undefined;
  for (let batch = 0; batch < 3; batch++) {
    const accounts = envelope.parse(await requestGraph("me/accounts", {
      fields: "id,name,access_token", limit: "100", appsecret_proof: proof, ...(after ? { after } : {}),
    }, long.access_token));
    for (const entry of accounts.data) {
      const candidate = pageSchema.safeParse(entry);
      if (candidate.success && candidate.data.id === settings.pageId) {
        page = candidate.data;
        break;
      }
    }
    after = accounts.paging?.next ? accounts.paging.cursors?.after : undefined;
    if (page || !after) break;
  }
  if (!page) {
    try {
      const candidate = pageSchema.safeParse(await requestGraph(settings.pageId, {
        fields: "id,name,access_token", appsecret_proof: proof,
      }, long.access_token));
      if (candidate.success && candidate.data.id === settings.pageId) page = candidate.data;
    } catch (error) {
      if (error instanceof FacebookError && error.status === 400) {
        console.warn("Facebook did not return the configured Page.", {
          status: error.status, code: error.providerCode, subcode: error.providerSubcode,
        });
      } else {
        throw error;
      }
    }
  }
  if (!page) throw new AppError(403, "Facebook did not grant access to the configured Page.");
  const posts = await fetchPosts(page.id, page.name, page.access_token, settings);
  const result = await storage().query(`
    INSERT INTO website_facebook_feed
      (site_id, connection_id, page_id, page_name, credential, posts, last_success, last_attempt, settings_id)
    SELECT $1, $2, $3, $4, $5, $6::jsonb, now(), now(), $9::uuid
    FROM website_content_state
    WHERE site_id = $1 AND document::jsonb#>>'{facebookApp,id}' IS NOT DISTINCT FROM ($9::uuid)::text AND EXISTS (
      SELECT FROM jsonb_array_elements(document::jsonb->'accounts') AS account
      WHERE account->>'role' = 'owner' AND account->>'stamp' = $7
    )
    AND EXISTS (
      SELECT FROM website_facebook_oauth
      WHERE site_id = $1 AND state_hash = $8 AND consumed AND expires_at > now()
      FOR UPDATE
    )
    ON CONFLICT (site_id) DO UPDATE SET
      connection_id = CASE WHEN website_facebook_feed.page_id = EXCLUDED.page_id
        AND website_facebook_feed.settings_id IS NOT DISTINCT FROM EXCLUDED.settings_id
        THEN website_facebook_feed.connection_id ELSE EXCLUDED.connection_id END,
      page_id = EXCLUDED.page_id, page_name = EXCLUDED.page_name, credential = EXCLUDED.credential,
      posts = EXCLUDED.posts, last_success = now(), last_attempt = now(),
      sync_id = NULL, status = 'connected', settings_id = EXCLUDED.settings_id
  `, [configuration().site, randomUUID(), page.id, page.name,
    seal(page.access_token, settings.key, page.id), JSON.stringify(posts), ownerStamp, stateHash(state, settings.id), settings.id]);
  if (!result.rowCount) throw new AppError(401, "Sign in again and restart the Facebook connection.");
}

export async function facebookConnection(settings?: FacebookSettings | null) {
  if (settings === undefined) settings = await facebookSettings();
  if (!settings) return null;
  const { rows } = await storage().query<Connection>(`
    SELECT connection_id, page_id, page_name, posts, last_success, status
    FROM website_facebook_feed WHERE site_id = $1 AND page_id = $2 AND settings_id IS NOT DISTINCT FROM $3::uuid
  `, [configuration().site, settings.pageId, settings.id]);
  return rows[0] ?? null;
}

export async function subscribeFacebookWebhook() {
  const settings = await requireSettings();
  if (!facebookWebhookToken()) return "webhook-unconfigured";
  const { rows } = await storage().query<{ credential: string }>(`
    SELECT credential FROM website_facebook_feed WHERE site_id = $1 AND page_id = $2 AND settings_id IS NOT DISTINCT FROM $3::uuid
  `, [configuration().site, settings.pageId, settings.id]);
  if (!rows[0]) return "webhook-reconnect";
  try {
    const token = unseal(rows[0].credential, settings.key, settings.pageId);
    const result = z.object({ success: z.boolean() }).parse(await requestGraph(`${settings.pageId}/subscribed_apps`, {
      subscribed_fields: "feed", appsecret_proof: appProof(token, settings.secret),
    }, token, "POST"));
    return result.success ? "webhook-enabled" : "webhook-failed";
  } catch (error) {
    if (error instanceof FacebookError && error.reconnect) return "webhook-reconnect";
    if (error instanceof FacebookError) {
      console.warn("Facebook Page subscription request failed.", {
        status: error.status, code: error.providerCode, subcode: error.providerSubcode,
      });
    }
    return "webhook-failed";
  }
}

export async function disconnectFacebook() {
  await storage().query("DELETE FROM website_facebook_oauth WHERE site_id = $1", [configuration().site]);
  await storage().query("DELETE FROM website_facebook_feed WHERE site_id = $1", [configuration().site]);
}

export async function syncFacebook(force = false) {
  const settings = await facebookSettings();
  if (!settings) return "unconfigured";
  const site = configuration().site;
  const syncId = randomUUID();
  const { rows } = await storage().query<Pick<Connection, "page_id" | "page_name"> & { credential: string }>(`
    UPDATE website_facebook_feed SET sync_id = $2, last_attempt = now()
    WHERE site_id = $1 AND page_id = $3 AND status <> 'reconnect' AND settings_id IS NOT DISTINCT FROM $5::uuid
      AND (sync_id IS NULL OR last_attempt < now() - interval '1 minute')
      AND ($4 OR last_attempt <= now() - interval '5 minutes')
    RETURNING page_id, page_name, credential
  `, [site, syncId, settings.pageId, force, settings.id]);
  const row = rows[0];
  if (!row) return "skipped";
  let posts: FacebookPost[];
  try {
    const token = unseal(row.credential, settings.key, row.page_id);
    posts = await fetchPosts(row.page_id, row.page_name, token, settings);
  } catch (error) {
    const status = error instanceof FacebookError && error.reconnect ? "reconnect" : "retry";
    await storage().query("UPDATE website_facebook_feed SET status = $3, sync_id = NULL WHERE site_id = $1 AND sync_id = $2",
      [site, syncId, status]);
    return status;
  }
  const result = await storage().query(`
    UPDATE website_facebook_feed SET posts = $3::jsonb, last_success = now(), status = 'connected', sync_id = NULL
    WHERE site_id = $1 AND sync_id = $2
  `, [site, syncId, JSON.stringify(posts)]);
  return result.rowCount ? "synced" : "skipped";
}

export async function websiteFacebookFeed(content: Content, state: State, limit = 6) {
  const campaign = Boolean(content.about.campaign);
  if (!campaign && !content.socialStrip.facebookConnection) return { posts: [], connected: false, pageUrl: undefined };
  const connection = await facebookConnection(await facebookSettings(state));
  const connected = Boolean(connection && (campaign || connection.connection_id === content.socialStrip.facebookConnection));
  const pageUrl = connected && connection ? `https://www.facebook.com/${connection.page_id}` : undefined;
  if (!connection || !connected || Date.now() - connection.last_success.getTime() >= 86400_000) {
    return { posts: [], connected, pageUrl };
  }
  return { posts: connection.posts.slice(0, limit), connected, pageUrl };
}
