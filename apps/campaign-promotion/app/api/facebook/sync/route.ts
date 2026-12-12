import { timingSafeEqual } from "node:crypto";
import { syncFacebook } from "../../../../lib/facebook";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const expected = process.env.FACEBOOK_SYNC_SECRET;
  const supplied = request.headers.get("authorization") ?? "";
  const headers = { "Cache-Control": "private, no-store" };
  if (!expected || expected.length < 32 || Buffer.byteLength(supplied) !== Buffer.byteLength(expected) + 7
      || !timingSafeEqual(Buffer.from(supplied), Buffer.from(`Bearer ${expected}`))) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  }
  const status = await syncFacebook();
  return Response.json({ status }, { status: status === "retry" || status === "reconnect" ? 503 : 200, headers });
}
