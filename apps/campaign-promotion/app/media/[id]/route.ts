import { configuration } from "../../../lib/config";
import { publicMediaUses } from "../../../lib/content";
import { currentAccount } from "../../../lib/auth";
import { published, readState, storage } from "../../../lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-f0-9-]{36}$/.test(id)) return new Response(null, { status: 404 });
  const state = await readState();
  const live = published(state);
  const isPublic = Boolean(live && publicMediaUses(live.content).some((use) => use.id === id));
  const asset = state.assets.find((item) => item.id === id);
  if (!asset || (!isPublic && !(await currentAccount()))) {
    return new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }
  const size = Number(new URL(request.url).searchParams.get("w"));
  const width = [320, 640, 1200].includes(size) ? size : 1200;
  const bytes = await storage().readMedia(configuration().site, id, width);
  if (!bytes) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "image/webp",
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": isPublic ? "public, max-age=300" : "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
