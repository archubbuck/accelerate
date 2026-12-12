import type { CampaignEvent, Participation } from "./content";

export const northCarolinaVoterResources: Participation["voterResources"] = [
  { label: "Register to vote", url: "https://www.ncsbe.gov/registering" },
  { label: "Check your registration or polling place", url: "https://vt.ncsbe.gov/RegLkup/" },
  { label: "North Carolina voting information", url: "https://www.ncsbe.gov/voting" },
];

function dayAfter(value: string) {
  return new Date(Date.parse(value) + 86_400_000).toISOString().slice(0, 10);
}

export function upcomingEvents(events: CampaignEvent[], now = Date.now()) {
  return events.filter((event) => event.status === "included" && event.start && (
    event.start.length === 10
      ? Date.parse(dayAfter(event.end || event.start)) + 14 * 3_600_000 > now
      : Date.parse(event.end || event.start) > now
  )).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}

export function eventDateLabel(start: string) {
  const [day, time] = start.split("T");
  const date = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeZone: "UTC" }).format(new Date(day));
  if (!time) return date;
  const hours = Number(time.slice(0, 2));
  const offset = time.endsWith("Z") ? "UTC" : `UTC${time.slice(-6)}`;
  return `${date} · ${hours % 12 || 12}:${time.slice(3, 5)} ${hours < 12 ? "AM" : "PM"} ${offset}`;
}

function escapeText(value: string) {
  return value.replaceAll("\\", "\\\\").replace(/\r?\n|\r/g, "\\n").replaceAll(";", "\\;").replaceAll(",", "\\,");
}

function fold(line: string) {
  let output = "";
  let length = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (length + size > 75) {
      output += "\r\n ";
      length = 1;
    }
    output += char;
    length += size;
  }
  return output;
}

const utc = (value: string) => new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, "");
const day = (value: string) => value.replaceAll("-", "");

export function eventCalendar(event: CampaignEvent, origin: string, publishedAt: string) {
  const allDay = event.start.length === 10;
  const dates = allDay
    ? [`DTSTART;VALUE=DATE:${day(event.start)}`, `DTEND;VALUE=DATE:${day(dayAfter(event.end || event.start))}`]
    : [`DTSTART:${utc(event.start)}`, ...(event.end ? [`DTEND:${utc(event.end)}`] : [])];
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Campaign Promotion//Events//EN", "BEGIN:VEVENT",
    `UID:${event.id}@${new URL(origin).hostname}`, `DTSTAMP:${utc(publishedAt)}`, ...dates,
    `SUMMARY:${escapeText(event.title)}`, `LOCATION:${escapeText(event.location)}`,
    ...(event.description ? [`DESCRIPTION:${escapeText(event.description)}`] : []),
    ...(event.rsvp ? [`URL:${event.rsvp}`] : []),
    "END:VEVENT", "END:VCALENDAR", "",
  ].map(fold).join("\r\n");
}
