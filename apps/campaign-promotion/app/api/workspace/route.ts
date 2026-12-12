import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import sharp from "sharp";
import { z } from "zod";
import { configuration } from "../../../lib/config";
import { contentSchema, mediaUses } from "../../../lib/content";
import { facebookAppInput, saveFacebookApp } from "../../../lib/facebook";
import { setupPreviewOwner } from "../../../lib/owner-setup";
import { cookieName, currentAccount, signIn } from "../../../lib/auth";
import {
  AppError, assertMedia, change, passwordHash, passwordMatches, publish, published, readState,
  requireOwner, restore, sameDraft, storage, workspace, type Account,
} from "../../../lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };
const username = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{1,79}$/);
const version = z.int().min(0);
const assetId = z.string().regex(/^[a-z0-9-]{1,50}$/);
const metadata = {
  title: z.string().trim().min(1).max(120),
  alt: z.string().trim().max(240),
  description: z.string().trim().max(500),
};
const action = z.discriminatedUnion("type", [
  z.object({ type: z.literal("login"), username, password: z.string().max(256) }),
  z.object({ type: z.literal("logout") }),
  z.object({ type: z.literal("saveFacebookApp"), settings: facebookAppInput }),
  z.object({ type: z.literal("setupOwner"), token: z.string().regex(/^[A-Za-z0-9_-]{43}$/), password: z.string().min(16).max(256) }),
  z.object({ type: z.literal("save"), expected: version, content: contentSchema }),
  z.object({ type: z.literal("publish"), expected: version, live: z.uuid().nullable(), key: z.uuid() }),
  z.object({ type: z.literal("restore"), expected: version, revision: z.uuid() }),
  z.object({ type: z.literal("archive"), id: assetId }),
  z.object({ type: z.literal("editMedia"), id: assetId, ...metadata }),
  z.object({ type: z.literal("addEditor"), username, password: z.string().min(16).max(256) }),
  z.object({ type: z.literal("revokeEditor"), username }),
  z.object({ type: z.literal("changePassword"), password: z.string().min(16).max(256) }),
]);

const maxUpload = 3_500_000;
const loginRate = new Map<string, { count: number; until: number }>();
let invalidLoginHash: string | undefined;

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: noStore });
}

function assertOrigin(request: Request) {
  if (request.headers.get("origin") !== configuration().origin) {
    throw new AppError(403, "Open the workspace at its configured address.");
  }
}

async function readJson(request: Request) {
  const limit = 1_048_576;
  if (Number(request.headers.get("content-length")) > limit) throw new AppError(413, "Request is too large.");
  const reader = request.body?.getReader();
  if (!reader) throw new AppError(400, "Request body is missing.");
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > limit) {
        await reader.cancel();
        throw new AppError(413, "Request is too large.");
      }
      chunks.push(chunk.value);
    }
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(Buffer.concat(chunks, length).toString("utf8")) as unknown;
}

async function requireAccount() {
  const account = await currentAccount();
  if (!account) throw new AppError(401, "Sign in to continue.");
  return account;
}

async function upload(request: Request, actor: Account) {
  const length = Number(request.headers.get("content-length"));
  if (!length || length > maxUpload + 16_384) throw new AppError(413, "Choose an image under 3.5 MB.");
  const form = await request.formData();
  const details = z.object(metadata).parse({
    title: form.get("title"), alt: form.get("alt"), description: form.get("description"),
  });
  const file = form.get("file");
  if (!(file instanceof File) || !file.size || file.size > maxUpload) throw new AppError(413, "Choose an image under 3.5 MB.");
  const input = Buffer.from(await file.arrayBuffer());
  const image = sharp(input, { limitInputPixels: 24_000_000 }).rotate();
  const id = randomUUID();
  let derivatives: Buffer[];
  let dimensions: { width: number; height: number };
  try {
    const info = await image.metadata();
    if (!["png", "jpeg", "webp", "heif"].includes(info.format) || (info.pages ?? 1) > 1) throw new Error("Invalid image format");
    const corrected = info.autoOrient;
    dimensions = { width: corrected.width, height: corrected.height };
    derivatives = await Promise.all([320, 640, 1200].map((width) =>
      image.clone().resize({ width, height: 1700, fit: "inside", withoutEnlargement: true }).webp({ quality: 84 }).toBuffer(),
    ));
  } catch {
    throw new AppError(422, "Upload a still PNG, JPEG, WebP, or AVIF image under 24 megapixels.");
  }
  const previous = form.get("previous");
  const { site } = configuration();
  const db = storage();
  try {
    for (const [index, width] of [320, 640, 1200].entries()) {
      await db.putMedia(site, id, width, derivatives[index]);
    }
    return await change(actor, "Uploaded media", (state) => {
      const existing = previous ? state.assets.find((item) => item.id === previous && !item.archived) : undefined;
      if (previous && !existing) throw new AppError(404, "Media to replace is unavailable.");
      state.assets.unshift({ ...details, ...dimensions, id, family: existing?.family ?? id, archived: false, addedAt: new Date().toISOString() });
      return id;
    });
  } catch (error) {
    // A lost database response may mean the metadata write succeeded. Retain the bytes
    // unless storage confirms this ID never became selectable.
    const attached = await readState().then((state) => state.assets.some((item) => item.id === id)).catch(() => true);
    if (!attached) await db.discardMedia(site, id).catch(() => undefined);
    throw error;
  }
}

async function login(data: { username: string; password: string }) {
  const now = Date.now();
  for (const [key, entry] of loginRate) if (entry.until <= now) loginRate.delete(key);
  const key = configuration().site;
  const attempt = loginRate.get(key) ?? { count: 0, until: now + 60_000 };
  if (attempt.count >= 20) throw new AppError(429, "Try signing in again in one minute.");
  loginRate.set(key, { ...attempt, count: attempt.count + 1 });
  const state = await readState();
  const user = state.accounts.find((account) => account.username === data.username);
  const hash = user?.passwordHash ?? (invalidLoginHash ??= passwordHash(randomUUID()));
  if (!passwordMatches(data.password, hash) || !user) throw new AppError(401, "Invalid username or password.");
  await signIn(user);
  return json({ ok: true });
}

function handle(error: unknown) {
  if (error instanceof AppError) return json({ error: error.message }, error.status);
  if (error instanceof z.ZodError) {
    return json({ error: error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join(" ") }, 422);
  }
  if (error instanceof SyntaxError) return json({ error: "Invalid request." }, 400);
  console.error("Content workspace request failed.", error instanceof Error ? error.name : "Unknown error");
  return json({ error: "The workspace could not complete this request." }, 500);
}

export async function GET() {
  try {
    const user = await requireAccount();
    return json(workspace(await readState(), user.role));
  } catch (error) {
    return handle(error);
  }
}

export async function POST(request: Request) {
  try {
    assertOrigin(request);
    if (request.headers.get("content-type")?.startsWith("multipart/form-data")) {
      const actor = await requireAccount();
      const uploaded = await upload(request, actor);
      return json({ ...workspace(uploaded.state, actor.role), asset: uploaded.value }, 201);
    }
    const data = action.parse(await readJson(request));
    if (data.type === "login") return login(data).catch(handle);
    if (data.type === "setupOwner") {
      await setupPreviewOwner(data.token, data.password);
      (await cookies()).delete(cookieName);
      return json({ ok: true });
    }
    if (data.type === "logout") {
      (await cookies()).delete(cookieName);
      return json({ ok: true });
    }
    const actor = await requireAccount();
    const { state, value } = await change(actor, {
      save: "Saved draft", publish: "Published website", restore: "Restored revision into draft", archive: "Archived media",
      editMedia: "Updated media metadata", addEditor: "Added editor", revokeEditor: "Revoked editor", changePassword: "Changed password",
      saveFacebookApp: "Saved Facebook app settings",
    }[data.type], (current, user) => {
      switch (data.type) {
        case "saveFacebookApp":
          requireOwner(user);
          saveFacebookApp(current, data.settings);
          break;
        case "save":
          sameDraft(current, data.expected);
          if ((current.draft.socialStrip.facebookConnection ?? null) !== (data.content.socialStrip.facebookConnection ?? null)) {
            requireOwner(user);
          }
          assertMedia(current, data.content);
          current.draft = data.content;
          current.draftVersion++;
          break;
        case "publish":
          return publish(current, user, data.key, data.expected, data.live);
        case "restore":
          restore(current, user, data.revision, data.expected);
          break;
        case "archive": {
          const asset = current.assets.find((item) => item.id === data.id);
          if (!asset) throw new AppError(404, "Media unavailable.");
          if ([current.draft, published(current)?.content].some((content) => content && mediaUses(content).some(({ id }) => id === asset.id))) {
            throw new AppError(409, "Remove this media from the draft and live site before archiving.");
          }
          asset.archived = true;
          break;
        }
        case "editMedia": {
          const asset = current.assets.find((item) => item.id === data.id && !item.archived);
          if (!asset) throw new AppError(404, "Media unavailable.");
          asset.title = data.title;
          asset.alt = data.alt;
          asset.description = data.description;
          break;
        }
        case "addEditor":
          requireOwner(user);
          if (current.accounts.length >= 25) throw new AppError(409, "This workspace already has 25 users.");
          if (current.accounts.some(({ username }) => username === data.username)) throw new AppError(409, "This username is already in use.");
          current.accounts.push({ username: data.username, role: "editor", stamp: randomUUID(), passwordHash: passwordHash(data.password) });
          break;
        case "revokeEditor":
          requireOwner(user);
          current.accounts = current.accounts.filter((account) => account.role !== "editor" || account.username !== data.username);
          break;
        case "changePassword":
          user.passwordHash = passwordHash(data.password);
          user.stamp = randomUUID();
          return user;
      }
      return null;
    }, data.type === "publish" ? data.key : undefined);
    if (data.type === "changePassword" && value && typeof value === "object") await signIn(value);
    return json({ ...workspace(state, actor.role), revision: typeof value === "string" ? value : undefined });
  } catch (error) {
    return handle(error);
  }
}
