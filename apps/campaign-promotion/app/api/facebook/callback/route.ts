import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { configuration } from "../../../../lib/config";
import { connectFacebook, consumeFacebookState, FacebookError, oauthCookie } from "../../../../lib/facebook";
import { AppError, readState } from "../../../../lib/store";

function result(status: string) {
  // The intermediate page returns navigation to the site before the Strict workspace cookie is needed.
  const target = new URL("/admin?section=social", configuration().origin);
  target.searchParams.set("facebook", status);
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Facebook connection</title><main><h1>Facebook connection</h1><p><a href="${target.pathname}?${target.searchParams.toString().replaceAll("&", "&amp;")}">Continue to Social updates</a></p></main></html>`, {
    headers: {
      "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer", "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    },
  });
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const state = params.get("state");
  const jar = await cookies();
  const cookie = jar.get(oauthCookie)?.value;
  if (!state || !cookie || !/^[a-f0-9]{64}$/.test(state) || !/^[a-f0-9]{64}$/.test(cookie)
      || !timingSafeEqual(Buffer.from(state), Buffer.from(cookie))) return result("expired");
  jar.set(oauthCookie, "", { path: "/api/facebook/callback", maxAge: 0 });
  try {
    const stamp = await consumeFacebookState(state);
    if (!stamp || !(await readState()).accounts.some((account) => account.role === "owner" && account.stamp === stamp)) {
      return result("expired");
    }
    const code = params.get("code");
    if (!code || code.length > 4096 || params.has("error")) return result("cancelled");
    await connectFacebook(code, stamp, state);
    return result("connected");
  } catch (error) {
    if (error instanceof AppError && error.status === 403) return result("missing-page");
    if (error instanceof FacebookError) {
      console.error("Facebook Graph rejected authorization.", {
        operation: error.operation, status: error.status, code: error.providerCode, subcode: error.providerSubcode,
      });
    } else {
      console.error("Facebook authorization failed.", { type: error instanceof Error ? error.name : "Unknown" });
    }
    return result("failed");
  }
}
