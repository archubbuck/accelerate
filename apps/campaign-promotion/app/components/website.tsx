import { currentAccount } from "../../lib/auth";
import { eventCalendar, eventDateLabel, upcomingEvents } from "../../lib/campaign-participation";
import type { CSSProperties, ReactNode } from "react";
import { mediaPath, mediaSources } from "../../lib/media-path";
import { campaignUpdates, issueAnchor } from "../../lib/campaign-content";
import { CampaignRefresh } from "./campaign-refresh";
import type { FacebookPost } from "../../lib/facebook";
import type { Community, Content, MediaUse, RichText } from "../../lib/content";
import { CampaignNavigation, External, PrimaryAction, Utilities, ScrollProgress, SectionEntrances, TopicTabs, WebsiteHeader } from "./website-controls";

function Picture({ media, avatar = false, eager = false }: { media: MediaUse; avatar?: boolean; eager?: boolean }) {
  return <img src={mediaPath(media.id)} srcSet={mediaSources(media.id)}
    sizes={avatar ? "40px" : "(max-width: 575px) 90vw, 558px"}
    alt={avatar ? "" : media.alt} loading={eager ? "eager" : "lazy"}
    style={{ objectPosition: `${media.x * 100}% ${media.y * 100}%` }} />;
}

function Prose({ value }: { value: RichText }) {
  return <>{value.map((paragraph, index) => <p key={index}>{paragraph.map((span, offset) => {
    const value = span.style === "strong" ? <strong>{span.text}</strong>
      : span.style === "emphasis" ? <em>{span.text}</em> : span.text;
    return <span key={offset}>{span.href ? <External href={span.href}>{value}</External> : value}</span>;
  })}</p>)}</>;
}

function SettingsLink() {
  return <a className="campaign-admin-link" href="/admin" aria-label="Settings" title="Settings">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M9.5 4.8 10 2h4l.5 2.8 2 1.15 2.7-.95 2 3.46-2.2 1.85v2.3l2.2 1.85-2 3.46-2.7-.95-2 1.15-.5 2.8h-4l-.5-2.8-2-1.15-2.7.95-2-3.46L5 12.6v-2.3L2.8 8.45l2-3.46 2.7.95Z" transform="translate(0 .55)" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  </a>;
}

type FacebookFeed = { posts: FacebookPost[]; connected: boolean; pageUrl?: string };

export function Website({ content, preview = false, facebook = { posts: [], connected: false } }: {
  content: Content; preview?: boolean; facebook?: FacebookFeed;
}) {
  const { about, header, identity, socialStrip, topics } = content;
  const posts = facebook.posts.length
    ? facebook.posts.map((post) => ({ ...post, avatar: null, photo: null }))
    : socialStrip.posts;
  const organization = identity.organization || "Your organization";
  const social = <section className="social-strip" aria-label="Social updates" data-section="social">
        <div className="site-container social-frame">
          {posts.length > 0 && <ul className="social-rail" aria-label="Recent posts">
            {posts.map((post) => <li key={post.id}>
              <article className={facebook.posts.length ? "post-card post-card-text" : "post-card"}>
                <div className="post-copy">
                  <div className="post-author">
                    {post.avatar ? <Picture media={post.avatar} avatar /> : <span className="post-avatar" aria-hidden="true">{post.author[0]?.toUpperCase()}</span>}
                    <div>
                      <strong>{post.author || "Social update"}</strong>
                      <time dateTime={post.date}>{new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(post.date))}</time>
                    </div>
                    <span className="post-badge" aria-hidden="true">f</span>
                  </div>
                  <p>{post.caption}</p>
                  <External href={post.url} className="post-link" label={`Read post by ${post.author} on ${post.date}`}>Read post</External>
                </div>
                {!facebook.posts.length && <div className="post-image">{post.photo && <Picture media={post.photo} />}</div>}
              </article>
            </li>)}
          </ul>}
          {socialStrip.profile && <External href={socialStrip.profile} label={socialStrip.profileLabel || "Visit social profile"} className="profile-arrow">
            <span aria-hidden="true" />
          </External>}
        </div>
      </section>;
  if (about.campaign) return <CampaignHomepage content={content} preview={preview} facebook={facebook} />;
  return <div className="public-site" id="top" tabIndex={-1}>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <WebsiteHeader header={header} name={organization} preview={preview} />
    <main id="main-content" tabIndex={-1}>
      {social}
      <section className="about-section" aria-labelledby="about-heading" data-section="about">
        <div className="site-container about-grid">
          <div className="about-left">
            <PrimaryAction action={header.primary} preview={preview} />
            <div className="about-copy" data-reveal>
              {(about.eyebrow || about.emphasis) && <p className="about-eyebrow">{about.eyebrow} <strong>{about.emphasis}</strong></p>}
              <h1 id="about-heading">{about.heading || "Introduce your organization"}</h1>
              <div className="about-prose"><Prose value={about.bio} /></div>
              {about.commitments.length > 0 && <>
                <h2 className="commitment-title">{about.commitmentTitle || "Our commitments"}</h2>
                <ul className="commitments">{about.commitments.map((item) => (
                  <li key={item.id}><span aria-hidden="true">✓</span><div>{item.text}</div></li>
                ))}</ul>
              </>}
            </div>
          </div>
          <div className="portrait-slot" data-reveal>
            {about.portrait ? <Picture media={about.portrait} eager /> : <div className="portrait-placeholder" role="img" aria-label="Portrait placeholder" />}
          </div>
        </div>
      </section>
      <section className="topics-section" aria-labelledby="topics-heading" data-section="topics">
        <div className="site-container topics-layout" data-reveal>
          <div className="topics-title">
            {topics.eyebrow && <p>{topics.eyebrow}</p>}
            <h2 id="topics-heading">{topics.heading || "Our priorities"}</h2>
          </div>
          <TopicTabs topics={topics.items} panels={topics.items.map((item) => <Prose key={item.id} value={item.body} />)} />
        </div>
      </section>
    </main>
    <SectionEntrances />
    <ScrollProgress />
    {!preview && <footer className="site-container workspace-entry"><SettingsLink /></footer>}
  </div>;
}

function visibleCommunity(community: Community | undefined, preview: boolean): Community | null | undefined {
  if (community?.story.trim()) return community;
  return preview || process.env.VERCEL_ENV === "preview" ? null : undefined;
}

async function CampaignShell({ content, preview, page, children }: {
  content: Content; preview: boolean; page: "home" | "issues" | "updates"; children: ReactNode;
}) {
  const { about, header, identity, topics } = content;
  const campaign = about.campaign!;
  const account = preview ? null : await currentAccount();
  const organization = identity.organization || "Your organization";
  const home = preview ? "/admin/preview" : "/";
  const sectionPrefix = page === "home" ? "" : home;
  const participation = campaign.participation;
  const hasParticipation = header.contact || participation?.volunteer || participation?.voterResources.length
    || upcomingEvents(participation?.events ?? []).length;
  const links = [
    { id: "about", label: campaign.aboutLink },
    { id: "issues", label: topics.items.length ? campaign.issuesLink : "" },
    { id: "community", label: visibleCommunity(campaign.community, preview) !== undefined ? "In the Community" : "" },
    { id: "updates", label: campaign.updatesLink },
    { id: "get-involved", label: hasParticipation ? "Get involved" : "" },
  ].filter(({ label }) => label).map(({ id, label }) => ({ href: `${sectionPrefix}#${id}`, label }));
  const brandStyle = identity.brand ? {
    "--campaign-navy": identity.brand.navy,
    "--campaign-paper": identity.brand.paper,
    "--campaign-coral": identity.brand.coral,
  } as CSSProperties : undefined;
  return <div className="public-site campaign-site" id="top" tabIndex={-1} style={brandStyle}>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <CampaignNavigation header={header} preview={preview} name={organization} links={links}
      accountBar={preview ? undefined : <div className="campaign-account-bar">
        <div className="site-container campaign-account-row">
          <span>Hello, {account?.username ?? "guest"}</span>
          <SettingsLink />
        </div>
      </div>}
      home={page === "home" ? undefined : home}
      wordmark={identity.logo ? <Picture media={identity.logo} /> : <strong>{organization}</strong>} />
    <main id="main-content" tabIndex={-1}>{children}</main>
    <footer className="campaign-footer">
      <div className="site-container">
        <Utilities header={header} emailIcon />
      </div>
    </footer>
    {header.disclosure && <div className="campaign-disclosure">
      <p className="site-container">{header.disclosure}</p>
    </div>}
  </div>;
}

function CampaignHomepage({ content, preview, facebook }: {
  content: Content; preview: boolean; facebook: FacebookFeed;
}) {
  const { about, identity, socialStrip, topics } = content;
  const campaign = about.campaign!;
  const community = visibleCommunity(campaign.community, preview);
  const organization = identity.organization || "Your organization";
  const summaries = topics.items.filter(({ summary }) => summary).slice(0, 3);
  const { latest, recent } = campaignUpdates(facebook.posts);
  const showPlaceholders = !facebook.connected && Boolean(socialStrip.profile);
  const issuesPath = preview ? "/admin/preview/issues" : "/issues";
  const updatesPath = preview ? "/admin/preview/updates" : "/updates";
  return <CampaignShell content={content} preview={preview} page="home">
      <section className="campaign-hero" aria-labelledby="campaign-heading">
        <div className="site-container campaign-hero-grid">
          <div className="campaign-hero-copy">
            {campaign.office && <p className="campaign-office">{campaign.office}</p>}
            <h1 id="campaign-heading">{organization}</h1>
            {campaign.tagline && <p className="campaign-tagline">{campaign.tagline}</p>}
            {campaign.introduction && <p className="campaign-introduction">{campaign.introduction}</p>}
          </div>
          {about.portrait && <div className="campaign-portrait"><Picture media={about.portrait} eager /></div>}
        </div>
      </section>
      <section className="site-container campaign-story" id="about" aria-labelledby="about-heading">
        <div>
          <h2 id="about-heading">{about.heading || campaign.aboutLink || "About"}</h2>
          <div className="campaign-prose"><Prose value={about.bio} /></div>
          {campaign.poster && <a className="campaign-poster" href={mediaPath(campaign.poster.id)} download>Download the campaign poster</a>}
        </div>
      </section>
      {topics.items.length > 0 && <section id="issues" aria-label={topics.heading || campaign.issuesLink || "Issues"}>
        {summaries.length > 0 ? <ul className="campaign-featured-issues">
          {summaries.map(({ id, label, summary }, index) => <li key={id}
            className={index === 0 ? "campaign-issue-feature" : "campaign-issue-option"}>
            <h2><a href={`${issuesPath}#${issueAnchor(id)}`}>{label}<span aria-hidden="true">→</span></a></h2>
            <p>{summary}</p>
            {index === 0 && <a className="campaign-index-link" href={issuesPath}>
              View all issues <span aria-hidden="true">→</span>
            </a>}
          </li>)}
        </ul> : <div className="site-container">
          <a className="campaign-index-link" href={issuesPath}>View all issues <span aria-hidden="true">→</span></a>
        </div>}
      </section>}
      {community !== undefined && <CampaignCommunity community={community} preview={preview} />}
      {latest || showPlaceholders ? <section id="updates" className="campaign-updates" aria-label="Campaign social posts">
        {latest ? <div className="campaign-post-strip">
          <UpdateCard post={latest} archive={updatesPath} />
          {recent.map((post) => <UpdateCard key={post.id} post={post} archive={updatesPath} />)}
        </div> : <div className="campaign-post-strip" aria-hidden="true">
          {["first", "second", "third"].map((slot) => <div key={slot} className="campaign-update-card campaign-post-placeholder">
            <span className="campaign-post-placeholder-meta" />
            <span className="campaign-post-placeholder-line" />
            <span className="campaign-post-placeholder-line" />
            <span className="campaign-post-placeholder-line" />
          </div>)}
        </div>}
      </section> : campaign.updatesLink && <section id="updates" className="campaign-updates" aria-label="Campaign social posts">
        <div className="campaign-update-card"><p>No updates have been published yet.</p></div>
      </section>}
      <CampaignParticipation content={content} preview={preview} />
      {!preview && facebook.connected && <CampaignRefresh />}
  </CampaignShell>;
}

function CampaignCommunity({ community, preview }: { community: Community | null; preview: boolean }) {
  const { headline, linkUrl, linkLabel, photo, story } = community ?? {
    headline: "A story from the community", photo: null, linkUrl: null, linkLabel: "",
    story: "This is a preview of how a community story will look. Add your own photo, headline, story, and link in Settings.",
  };
  const label = linkLabel || "Read more";
  const issueLink = linkUrl && /^\/issues(?:[?#]|$)/.test(linkUrl);
  const href = preview && issueLink ? `/admin/preview${linkUrl}` : linkUrl;
  return <section id="community" className="campaign-community" aria-labelledby="community-heading">
    <div className={`site-container campaign-community-grid${photo || !community ? " has-photo" : ""}`}>
      {photo && <div className="campaign-community-photo"><Picture media={photo} /></div>}
      {!community && <div className="campaign-community-placeholder">Photo placeholder</div>}
      <div className="campaign-community-copy">
        {headline && <p className="campaign-community-label">In the Community</p>}
        <h2 id="community-heading">{headline || "In the Community"}</h2>
        <p className="campaign-community-story">{story}</p>
        {href && (href.startsWith("/")
          ? <a className="campaign-section-link" href={href}>{label}</a>
          : <External className="campaign-section-link" href={href}>{label}</External>)}
      </div>
    </div>
  </section>;
}

function UpdateCard({ post, archive }: { post: FacebookPost; archive?: string }) {
  const id = `update-${post.id}`;
  const excerpt = post.caption.length > 140
    ? `${post.caption.slice(0, 140).replace(/\s+\S*$/, "")}…`
    : post.caption;
  return <article className="campaign-update-card" id={archive ? undefined : id}>
    <p className="campaign-update-meta">
      Facebook · <time dateTime={post.date}>
        {new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(post.date))}
      </time>
    </p>
    <p>{archive ? excerpt : post.caption}</p>
    {archive
      ? <a href={`${archive}#${id}`}>Read update</a>
      : <External href={post.url} label={`Read update by ${post.author} on ${post.date}`}>Read original update</External>}
  </article>;
}

export function CampaignIssues({ content, preview = false }: { content: Content; preview?: boolean }) {
  const { topics, about } = content;
  return <CampaignShell content={content} preview={preview} page="issues">
    <div className="site-container campaign-subpage">
      <h1>{about.campaign?.issuesLink || "Issues"}</h1>
      {topics.items.length > 0 && <nav aria-label="On this page">
        <ul className="campaign-issue-index">{topics.items.map(({ id, label }) =>
          <li key={id}><a href={`#${issueAnchor(id)}`}>{label}</a></li>
        )}</ul>
      </nav>}
      {topics.items.map(({ id, label, body }) => <section key={id} id={issueAnchor(id)}
        aria-labelledby={`${issueAnchor(id)}-heading`} className="campaign-issue">
        <h2 id={`${issueAnchor(id)}-heading`}>{label}</h2>
        <div className="campaign-prose"><Prose value={body} /></div>
      </section>)}
      {about.commitments.length > 0 && <details className="campaign-commitments campaign-issue">
        <summary>{about.commitmentTitle || "Our commitments"}</summary>
        <ul>{about.commitments.map(({ id, text }) => <li key={id}>{text}</li>)}</ul>
      </details>}
    </div>
  </CampaignShell>;
}

export function CampaignArchive({ content, facebook, preview = false }: {
  content: Content; facebook: FacebookFeed; preview?: boolean;
}) {
  const { socialStrip, about } = content;
  const { all } = campaignUpdates(facebook.posts);
  const socialPage = facebook.pageUrl ?? socialStrip.profile;
  return <CampaignShell content={content} preview={preview} page="updates">
    <div className="site-container campaign-subpage">
      <h1>{about.campaign?.updatesLink || "Updates"}</h1>
      {all.length ? <div className="campaign-update-list">
        {all.map((post) => <UpdateCard key={post.id} post={post} />)}
      </div> : <p>No updates have been published yet.</p>}
      {socialPage && <External href={socialPage} className="campaign-section-link">
        {socialStrip.profileLabel || "Follow the campaign"}
      </External>}
    </div>
    {!preview && facebook.connected && <CampaignRefresh />}
  </CampaignShell>;
}

function CampaignParticipation({ content, preview }: { content: Content; preview: boolean }) {
  const { contact } = content.header;
  const participation = content.about.campaign?.participation;
  const volunteer = participation?.volunteer;
  const events = upcomingEvents(participation?.events ?? []);
  const voterResources = participation?.voterResources ?? [];
  if (!contact && !volunteer && !events.length && !voterResources.length) return null;
  return <section className="campaign-participation" id="get-involved" aria-labelledby="participation-heading">
    <div className="campaign-participation-grid">
      <div className="campaign-participation-feature">
        <h2 id="participation-heading">Get involved</h2>
        {(contact || volunteer) && <div className="campaign-participation-actions">
          {contact && <a href={`mailto:${contact.email}`} className="public-action">{contact.label || "Contact the campaign"}</a>}
          {volunteer && <External href={volunteer} className={contact ? "campaign-volunteer-link" : "public-action"}>Volunteer signup</External>}
        </div>}
      </div>
      {voterResources.length > 0 && <div className="campaign-voter-panel">
        <h3>Voter information</h3>
        <ul className="campaign-voter-links">
          {voterResources.map(({ label, url }, index) =>
            <li key={`${url}-${index}`}><External href={url}>{label}
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor"
                strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                <path d="M4 12 12 4M5 4h7v7" />
              </svg>
            </External></li>)}
        </ul>
      </div>}
    </div>
    {events.length > 0 && <div className="site-container campaign-participation-group">
      <h3>Upcoming events</h3>
      <ul className="campaign-update-list campaign-event-list">
        {events.map((event) => <li key={event.id} className="campaign-update-card">
          <h4>{event.title}</h4>
          <time dateTime={event.start}>{eventDateLabel(event.start)}</time>
          {event.end && <p>Ends <time dateTime={event.end}>{eventDateLabel(event.end)}</time></p>}
          <p>{event.location}</p>
          {event.description && <p>{event.description}</p>}
          <div className="campaign-event-links">
            {event.rsvp && <External href={event.rsvp} label={`RSVP for ${event.title}`}>RSVP</External>}
            <a download="campaign-event.ics" aria-label={`Add ${event.title} to calendar`} href={preview
              ? `data:text/calendar;charset=utf-8,${encodeURIComponent(eventCalendar(event, "https://preview.invalid", new Date().toISOString()))}`
              : `/events/${event.id}/calendar`}>Add to calendar</a>
          </div>
        </li>)}
      </ul>
    </div>}
  </section>;
}
