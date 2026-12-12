import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { configuration } from "./config";
import { AppError, change, passwordHash, readState } from "./store";

function setupConfiguration() {
  if (process.env.VERCEL_ENV !== "preview") return null;
  const value = process.env.CONTENT_OWNER_SETUP ?? "";
  const match = /^([a-z0-9-]+):(\d{13}):([a-f0-9]{64})$/.exec(value);
  if (!match) return null;
  const [, site, expiration, digest] = match;
  const expiresAt = Number(expiration);
  if (site !== configuration().site || expiresAt <= Date.now()) return null;
  return { digest, expiresAt };
}

export async function previewOwnerSetupAvailable() {
  const setup = setupConfiguration();
  return Boolean(setup && !(await readState()).consumedOwnerSetups?.[setup.digest]);
}

export async function setupPreviewOwner(token: string, password: string) {
  const setup = setupConfiguration();
  const unavailable = () => new AppError(403, "This owner setup link is invalid, expired, or already used.");
  const digest = createHash("sha256").update(token).digest();
  if (!setup || !timingSafeEqual(digest, Buffer.from(setup.digest, "hex"))) throw unavailable();
  const { owner } = configuration();
  const state = await readState();
  const account = state.accounts.find(({ username, role }) => role === "owner" && username === owner);
  if (!account || state.consumedOwnerSetups?.[setup.digest]) throw unavailable();
  const hash = passwordHash(password);
  await change(account, "Set Preview owner password", (current, member) => {
    if (setup.expiresAt <= Date.now() || current.consumedOwnerSetups?.[setup.digest]) throw unavailable();
    current.consumedOwnerSetups = Object.fromEntries(Object.entries(current.consumedOwnerSetups ?? {})
      .filter(([, expiresAt]) => expiresAt > Date.now()));
    current.consumedOwnerSetups[setup.digest] = setup.expiresAt;
    member.passwordHash = hash;
    member.stamp = randomUUID();
  });
}
