import assert from "node:assert/strict";
import { test } from "node:test";
import { eventCalendar, eventDateLabel, upcomingEvents } from "../lib/campaign-participation";
import { publicationContent, publicationIssues, type CampaignEvent } from "../lib/content";
import { initialContent } from "../lib/fixtures";

const event: CampaignEvent = {
  id: "00000000-0000-4000-8000-000000000101", status: "included", title: "Campaign event", location: "Community room, Gaston County",
  start: "2027-01-15T18:00-05:00", end: "2027-01-15T19:00-05:00", description: "Bring a friend; RSVP in advance.", rsvp: null,
};

test("calendar downloads preserve local event time and escape calendar text", () => {
  const file = eventCalendar(event, "https://example.org", "2026-12-12T00:00:00Z");
  assert.match(file, /DTSTART:20270115T230000Z\r\nDTEND:20270116T000000Z/);
  assert.ok(file.includes("LOCATION:Community room\\, Gaston County"));
  assert.ok(file.includes("DESCRIPTION:Bring a friend\\; RSVP in advance."));
  assert.match(eventDateLabel(event.start), /6:00 PM UTC-05:00/);
  const allDay = eventCalendar({ ...event, start: "2027-01-15", end: "2027-01-16" }, "https://example.org", "2026-12-12T00:00:00Z");
  assert.match(allDay, /DTSTART;VALUE=DATE:20270115\r\nDTEND;VALUE=DATE:20270117/);
});

test("participation omits archived events and validates published event dates", () => {
  const draft = initialContent("sydnie");
  draft.about.campaign!.participation!.events = [{ ...event, end: "2027-01-14" }, { ...event, status: "archived" }];
  const published = publicationContent(draft);
  assert.equal(published.about.campaign!.participation!.events.length, 1);
  assert.match(publicationIssues(published, "https://example.org").join(" "), /end date or time after the start/);
  assert.deepEqual(upcomingEvents([event], Date.parse("2027-01-16T01:00Z")), []);
  assert.deepEqual(upcomingEvents([event], Date.parse("2027-01-15T22:00Z")).map(({ id }) => id), [event.id]);
});
