import { createHmac, timingSafeEqual } from "node:crypto";
import { facebookConnection, facebookSettings, facebookWebhookToken, syncFacebook } from "../../../../lib/facebook";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
const maxBody = 512 * 1024;

export async function GET(request: Request) {
  const token = facebookWebhookToken();
  if (!token || !(await facebookSettings())) return new Response(null, { status: 404, headers });
  const params = new URL(request.url).searchParams;
  const supplied = Buffer.from(params.get("hub.verify_token") ?? "");
  const expected = Buffer.from(token);
  const challenge = params.get("hub.challenge");
  if (params.get("hub.mode") !== "subscribe" || !challenge || !/^\d{1,64}$/.test(challenge)
    || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return new Response(null, { status: 403, headers });
  }
  return new Response(challenge, { headers });
}

export async function POST(request: Request) {
  const settings = await facebookSettings();
  if (!facebookWebhookToken() || !settings) return new Response(null, { status: 404, headers });
  const signature = request.headers.get("x-hub-signature-256") ?? "";
  if (!/^sha256=[a-f\d]{64}$/i.test(signature)) return new Response(null, { status: 401, headers });
  if (Number(request.headers.get("content-length")) > maxBody) return new Response(null, { status: 413, headers });
  const body = Buffer.from(await request.arrayBuffer());
  if (body.length > maxBody) return new Response(null, { status: 413, headers });
  const expected = createHmac("sha256", settings.secret).update(body).digest();
  if (!timingSafeEqual(Buffer.from(signature.slice(7), "hex"), expected)) return new Response(null, { status: 401, headers });

  let event: { object?: string; entry?: { id?: string; changes?: { field?: string }[] }[] } | null;
  try {
    event = JSON.parse(body.toString("utf8"));
  } catch {
    return new Response(null, { status: 400, headers });
  }
  const relevant = event?.object === "page" && Array.isArray(event.entry) && event.entry.some(
    (entry) => entry?.id === settings.pageId && Array.isArray(entry.changes) && entry.changes.some(
      (change) => change?.field === "feed",
    ),
  );
  if (!relevant) return new Response(null, { status: 200, headers });

  const connection = await facebookConnection(settings);
  if (!connection || connection.status === "reconnect") return new Response(null, { status: 200, headers });
  const status = await syncFacebook(true);
  // Let Meta retry if an earlier refresh is still running or the provider is temporarily unavailable.
  return new Response(null, { status: status === "skipped" || status === "retry" ? 503 : 200, headers });
}
