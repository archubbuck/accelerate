import { configuration } from "../../../../lib/config";
import { eventCalendar } from "../../../../lib/campaign-participation";
import { published, readState } from "../../../../lib/store";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const live = published(await readState());
  const event = live?.content.about.campaign?.participation?.events.find((item) =>
    item.id === id && item.status === "included" && item.start);
  if (!event || !live) return new Response(null, { status: 404 });
  return new Response(eventCalendar(event, configuration().origin, live.at), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="campaign-event.ics"',
      "Cache-Control": "no-store",
    },
  });
}
