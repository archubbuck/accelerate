import { cookies } from "next/headers";
import { currentAccount } from "../../../../lib/auth";
import { configuration } from "../../../../lib/config";
import { AppError, requireOwner } from "../../../../lib/store";
import { disconnectFacebook, oauthCookie, oauthLifetime, startFacebook, subscribeFacebookWebhook, syncFacebook } from "../../../../lib/facebook";

const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  try {
    const { origin, local } = configuration();
    if (request.headers.get("origin") !== origin) throw new AppError(403, "Open the workspace at its configured address.");
    const account = await currentAccount();
    if (!account) throw new AppError(401, "Sign in to continue.");
    requireOwner(account);
    const operation = new URL(request.url).searchParams.get("action");
    if (operation === "connect") {
      const { url, state } = await startFacebook(account);
      (await cookies()).set(oauthCookie, state, {
        httpOnly: true, secure: !local, sameSite: "lax", maxAge: oauthLifetime, path: "/api/facebook/callback",
      });
      return new Response(null, { status: 303, headers: { ...headers, Location: url.href } });
    }
    const back = new URL("/admin?section=social", origin);
    if (operation === "disconnect") {
      await disconnectFacebook();
    } else if (operation === "subscribe") {
      back.searchParams.set("facebook", await subscribeFacebookWebhook());
    } else if (operation === "sync") {
      back.searchParams.set("facebook", await syncFacebook(true));
    } else {
      throw new AppError(400, "Unknown Facebook action.");
    }
    return new Response(null, { status: 303, headers: { ...headers, Location: back.href } });
  } catch (error) {
    if (error instanceof AppError) return Response.json({ error: error.message }, { status: error.status, headers });
    console.error("Facebook connection action failed.");
    return Response.json({ error: "The Facebook action could not be completed." }, { status: 500, headers });
  }
}
