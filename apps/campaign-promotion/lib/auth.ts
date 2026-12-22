import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { configuration } from "./config";
import { readState, type Account } from "./store";

export const cookieName = "accelerator_website_session";
const lifetime = 8 * 60 * 60;
type Session = { user: string; stamp: string; site: string; exp: number };

function signature(payload: string) {
  return createHmac("sha256", configuration().secret).update(payload).digest("base64url");
}

export async function signIn(account: Account) {
  const config = configuration();
  const payload = Buffer.from(JSON.stringify({
    user: account.username, stamp: account.stamp, site: config.site, exp: Date.now() + lifetime * 1000,
  } satisfies Session)).toString("base64url");
  (await cookies()).set(cookieName, `${payload}.${signature(payload)}`, {
    httpOnly: true, secure: !config.local, sameSite: "strict", path: "/", maxAge: lifetime,
  });
}

export async function currentAccount() {
  const value = (await cookies()).get(cookieName)?.value;
  if (!value || value.length > 1024) return null;
  const [payload, signed, extra] = value.split(".");
  if (!payload || !signed || extra !== undefined) return null;
  const expected = Buffer.from(signature(payload));
  const received = Buffer.from(signed);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
  let session: Session;
  try {
    session = JSON.parse(Buffer.from(payload, "base64url").toString());
  } catch {
    return null;
  }
  if (session.site !== configuration().site || !(session.exp > Date.now())) return null;
  return (await readState()).accounts.find(({ username, stamp }) => username === session.user && stamp === session.stamp) ?? null;
}
