import type { CSSProperties, ReactNode } from "react";
import { mediaPath, mediaSources } from "../../lib/media-path";
import type { FacebookPost } from "../../lib/facebook";
import type { Content, MediaUse, RichText } from "../../lib/content";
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

export function Website({ content, preview = false, facebook = [] }: {
  content: Content; preview?: boolean; facebook?: FacebookPost[];
}) {
  const { about, header, identity, socialStrip, topics } = content;
  const posts = facebook.length
    ? facebook.map((post) => ({ ...post, avatar: null, photo: null }))
    : socialStrip.posts;
  const organization = identity.organization || "Your organization";
  const social = <section className="social-strip" aria-label="Social updates" data-section="social">
        <div className="site-container social-frame">
          {posts.length > 0 && <ul className="social-rail" aria-label="Recent posts">
            {posts.map((post) => <li key={post.id}>
              <article className={facebook.length ? "post-card post-card-text" : "post-card"}>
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
                {!facebook.length && <div className="post-image">{post.photo && <Picture media={post.photo} />}</div>}
              </article>
            </li>)}
          </ul>}
          {socialStrip.profile && <External href={socialStrip.profile} label={socialStrip.profileLabel || "Visit social profile"} className="profile-arrow">
            <span aria-hidden="true" />
          </External>}
        </div>
      </section>;
  if (about.campaign) return <CampaignHomepage content={content} preview={preview} social={posts.length ? social : null} />;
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
  </div>;
}

function CampaignHomepage({ content, preview, social }: {
  content: Content; preview: boolean; social: ReactNode;
}) {
  const { about, header, identity, socialStrip, topics } = content;
  const campaign = about.campaign!;
  const organization = identity.organization || "Your organization";
  const summaries = topics.items.filter(({ summary }) => summary).slice(0, 3);
  const hasUpdates = Boolean(social || socialStrip.profile);
  const links = [
    { href: "#about", label: campaign.aboutLink },
    { href: "#issues", label: topics.items.length ? campaign.issuesLink : "" },
    { href: "#updates", label: hasUpdates ? campaign.updatesLink : "" },
  ].filter(({ label }) => label);
  const brandStyle = identity.brand ? {
    "--campaign-navy": identity.brand.navy,
    "--campaign-paper": identity.brand.paper,
    "--campaign-coral": identity.brand.coral,
  } as CSSProperties : undefined;
  return <div className="public-site campaign-site" id="top" tabIndex={-1} style={brandStyle}>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <CampaignNavigation header={header} preview={preview} name={organization} links={links}
      wordmark={identity.logo ? <Picture media={identity.logo} /> : <strong>{organization}</strong>} />
    <main id="main-content" tabIndex={-1}>
      <section className="campaign-hero" aria-labelledby="campaign-heading">
        <div className="site-container campaign-hero-grid">
          <div className="campaign-hero-copy">
            {campaign.office && <p className="campaign-office">{campaign.office}</p>}
            <h1 id="campaign-heading">{organization}</h1>
            {campaign.tagline && <p className="campaign-tagline">{campaign.tagline}</p>}
            {campaign.introduction && <p className="campaign-introduction">{campaign.introduction}</p>}
            <div className="campaign-hero-actions">
              <PrimaryAction action={header.primary} preview={preview} />
              {campaign.aboutLink && <a href="#about">{campaign.aboutLink}</a>}
            </div>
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
        {about.commitments.length > 0 && <details className="campaign-commitments">
          <summary>{about.commitmentTitle || "Our commitments"}</summary>
          <ul>{about.commitments.map(({ id, text }) => <li key={id}>{text}</li>)}</ul>
        </details>}
      </section>
      {topics.items.length > 0 && <section id="issues" className="campaign-issues" aria-labelledby="topics-heading">
        <div className="site-container">
          <h2 id="topics-heading">{topics.heading || campaign.issuesLink || "Issues"}</h2>
          {summaries.length > 0 && <ul className="campaign-priorities">
            {summaries.map(({ id, label, summary }) => <li key={id}>
              <h3>{label}</h3><p>{summary}</p>
            </li>)}
          </ul>}
          <div className="campaign-topic-details">
            <h3>Explore the issues</h3>
            <TopicTabs topics={topics.items} panels={topics.items.map(({ id, body }) => <Prose key={id} value={body} />)} />
          </div>
        </div>
      </section>}
      {hasUpdates && <section id="updates" className="campaign-updates" aria-labelledby="updates-heading">
        <div className="site-container">
          <h2 id="updates-heading">Latest from the campaign</h2>
          {!social && socialStrip.profile && <External href={socialStrip.profile}>
            {socialStrip.profileLabel || "Follow the campaign"}
          </External>}
        </div>
        {social}
      </section>}
    </main>
    <footer className="campaign-footer">
      <div className="site-container">
        {header.disclosure && <p>{header.disclosure}</p>}
        <Utilities header={header} />
      </div>
    </footer>
  </div>;
}
