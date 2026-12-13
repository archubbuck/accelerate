import { z } from "zod";

const text = (max: number) => z.string().trim().max(max).refine(
  (value) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value),
  "Use plain text without control characters.",
);
export const httpsUrl = z.url({ protocol: /^https$/ }).max(2048).refine((value) => {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return !url.username && !url.password;
}, "Use an HTTPS URL without credentials.");
const localDestinations = [z.object({ kind: z.literal("top") }), z.object({ kind: z.literal("home") })] as const;
export const destination = z.discriminatedUnion("kind", [
  ...localDestinations,
  z.object({ kind: z.literal("external"), url: httpsUrl }),
]);
const campaignBrand = z.object({
  navy: z.string().regex(/^#[0-9a-f]{6}$/i),
  paper: z.string().regex(/^#[0-9a-f]{6}$/i),
  coral: z.string().regex(/^#[0-9a-f]{6}$/i),
});
const action = z.object({ label: text(40).min(1), destination });
const primaryAction = action.extend({
  destination: z.discriminatedUnion("kind", [
    ...localDestinations,
    z.object({ kind: z.literal("external"), url: z.string().trim().pipe(z.union([z.literal(""), httpsUrl])) }),
  ]),
});
const media = z.object({
  id: z.string().regex(/^(?:[a-z0-9-]{1,50}|[0-9a-f-]{36})$/),
  alt: text(240),
  x: z.number().min(0).max(1).default(0.5),
  y: z.number().min(0).max(1).default(0.5),
});
export type MediaUse = z.infer<typeof media>;
export type Destination = z.infer<typeof destination>;
const span = z.object({
  text: z.string().max(12000),
  style: z.enum(["plain", "strong", "emphasis"]).default("plain"),
  href: httpsUrl.optional(),
});
const rich = (total: number, max: number) => z.array(z.array(span).min(1).max(100)).max(max)
  .refine((paragraphs) => paragraphs.flat().reduce((length, item) => length + item.text.length, 0) <= total,
    `Use at most ${total} characters.`);
export type RichText = z.infer<ReturnType<typeof rich>>;
const record = z.object({ id: z.uuid(), status: z.enum(["draft", "included", "archived"]) });
const eventDate = z.union([z.iso.date(), z.iso.datetime({ offset: true })]);
const campaignEvent = record.extend({
  title: text(100), location: text(200), description: text(600),
  start: z.union([eventDate, z.literal("")]),
  end: z.union([eventDate, z.literal("")]),
  rsvp: httpsUrl.nullable(),
});
const community = z.object({
  photo: media.nullable(),
  headline: text(120),
  story: text(3000),
  linkLabel: text(80),
  linkUrl: z.union([httpsUrl, z.string().max(2048).regex(/^\/(?!\/)[^\s\\]*$/, "Use a site path or HTTPS URL.")]).nullable(),
});
export type Community = z.infer<typeof community>;

const participation = z.object({
  volunteer: httpsUrl.nullable(),
  voterResources: z.array(z.object({ label: text(80).min(1), url: httpsUrl })).max(6),
  events: z.array(campaignEvent).max(24),
});
export type CampaignEvent = z.infer<typeof campaignEvent>;
export type Participation = z.infer<typeof participation>;

const seo = z.object({
  title: text(80),
  description: text(320),
  canonical: httpsUrl.nullable(),
  shareTitle: text(100),
  shareDescription: text(300),
  image: media.nullable(),
  index: z.boolean().nullable(),
});

export const contentSchema = z.object({
  schemaVersion: z.literal(1),
  identity: z.object({
    name: text(100), organization: text(100), description: text(200),
    brand: campaignBrand.optional(),
    favicon: media.nullable(), logo: media.nullable(), alternateLogo: media.nullable(), shareImage: media.nullable(),
  }),
  header: z.object({
    disclosure: text(220),
    contact: z.object({ email: z.email().max(254), label: text(80) }).nullable(),
    socials: z.array(z.object({
      platform: z.enum(["LinkedIn", "Facebook", "Instagram"]), url: httpsUrl, name: text(80),
    })).max(3).refine((items) => new Set(items.map(({ platform }) => platform)).size === items.length, "Use each platform once."),
    home: action,
    primary: primaryAction.nullable(),
  }),
  socialStrip: z.object({
    facebookConnection: z.uuid().nullable().optional(),
    featuredPostId: z.uuid().nullable().optional(),
    profile: httpsUrl.nullable(),
    profileLabel: text(80),
    posts: z.array(record.extend({
      author: text(100), date: z.iso.date(), caption: text(2000), url: httpsUrl,
      avatar: media.nullable(), photo: media.nullable(),
    })).max(30),
  }),
  about: z.object({
    eyebrow: text(24), emphasis: text(75), heading: text(100), bio: rich(5000, 12),
    campaign: z.object({
      office: text(120), tagline: text(120), introduction: text(400),
      aboutLink: text(40), issuesLink: text(40), updatesLink: text(40),
      poster: media.nullable(),
      participation: participation.optional(),
      community: community.optional(),
    }).optional(),
    portrait: media.nullable(), commitmentTitle: text(90),
    commitments: z.array(record.extend({ text: text(300) })).max(24),
  }),
  topics: z.object({
    eyebrow: text(100), heading: text(100),
    items: z.array(record.extend({ label: text(60), summary: text(320).optional(), body: rich(12000, 30) })).max(12),
  }),
  seo: z.object({ defaults: seo, home: seo }),
}).superRefine((content, ctx) => {
  const collections = [
    ["socialStrip", "posts", content.socialStrip.posts],
    ["about", "commitments", content.about.commitments],
    ["topics", "items", content.topics.items],
    ["about", "campaign", content.about.campaign?.participation?.events ?? []],
  ] as const;
  for (const [section, field, records] of collections) {
    if (new Set(records.map(({ id }) => id)).size !== records.length) {
      ctx.addIssue({ code: "custom", path: [section, field], message: "Record IDs must be unique." });
    }
  }
});

export type Content = z.infer<typeof contentSchema>;
export type RecordStatus = z.infer<typeof record>["status"];

export function publicationContent(content: Content): Content {
  const snapshot = structuredClone(content);
  snapshot.socialStrip.posts = snapshot.socialStrip.posts.filter(included).slice(0, content.about.campaign ? 30 : 5);
  snapshot.about.commitments = snapshot.about.commitments.filter(included);
  snapshot.topics.items = snapshot.topics.items.filter(included);
  const campaign = snapshot.about.campaign;
  if (campaign?.community && !campaign.community.story.trim()) delete campaign.community;
  const participation = campaign?.participation;
  if (participation) participation.events = participation.events.filter(included);
  return snapshot;
}

function included(item: { status: RecordStatus }) {
  return item.status === "included";
}

export function mediaUses(content: Content) {
  return [
    content.identity.favicon, content.identity.logo, content.identity.alternateLogo, content.identity.shareImage,
    content.about.portrait, content.about.campaign?.poster ?? null, content.about.campaign?.community?.photo ?? null,
    content.seo.defaults.image, content.seo.home.image,
    ...content.socialStrip.posts.flatMap(({ avatar, photo }) => [avatar, photo]),
  ].filter((value): value is MediaUse => value !== null);
}

export function publicMediaUses(content: Content) {
  const identity = { ...content.identity, logo: content.about.campaign ? content.identity.logo : null, alternateLogo: null };
  return mediaUses({ ...content, identity });
}

export function publicationIssues(content: Content, origin: string) {
  const issues: string[] = [];
  if (!content.identity.name || !content.identity.organization) issues.push("Enter a website and organization name.");
  if (!content.about.heading || !hasText(content.about.bio)) issues.push("Enter the About heading and biography.");
  if (!content.about.portrait?.alt) issues.push("Select an About portrait and provide alternative text.");
  if (content.about.commitments.length && !content.about.commitmentTitle) issues.push("Enter the commitments heading.");
  if (content.about.commitments.some((item) => !item.text)) issues.push("Complete the included commitments.");
  if (!content.topics.heading) issues.push("Enter a Topics heading.");
  if (content.topics.items.some((item) => !item.label || !hasText(item.body))) issues.push("Complete the included topics.");
  if (new Set(content.topics.items.map(({ label }) => label.toLowerCase())).size !== content.topics.items.length) {
    issues.push("Give each included topic a distinct label.");
  }
  if (content.socialStrip.posts.some(({ author, caption, photo }) => !author || !caption || (photo && !photo.alt))) {
    issues.push("Complete the included posts and provide alternative text for post photos.");
  }
  const community = content.about.campaign?.community;
  if (community?.story && community.photo && !community.photo.alt) issues.push("Provide alternative text for the community photo.");
  for (const event of content.about.campaign?.participation?.events ?? []) {
    if (!event.title || !event.location || !event.start) {
      issues.push("Enter a title, location and start date for each included event.");
    }
    if (event.end && (!event.start || (event.start.length === 10) !== (event.end.length === 10)
        || Date.parse(event.end) <= Date.parse(event.start))) {
      issues.push("Use matching date formats and an end date or time after the start for each included event.");
    }
  }
  if ([content.seo.defaults.canonical, content.seo.home.canonical].some((url) => {
    if (!url) return false;
    const canonical = new URL(url);
    return canonical.origin !== origin || canonical.pathname !== "/" || Boolean(canonical.hash || canonical.search);
  })) {
    issues.push("Keep canonical URLs on the configured homepage.");
  }
  return issues;
}

function hasText(value: RichText) {
  return value.flat().some((item) => item.text.trim().length);
}

export function paragraphs(...values: string[]): RichText {
  return values.map((text) => [{ text, style: "plain" }]);
}

export function hrefFor(value: Destination, preview = false) {
  if (value.kind === "external") return value.url;
  if (value.kind === "top") return "#top";
  return preview ? "/admin/preview" : "/";
}
