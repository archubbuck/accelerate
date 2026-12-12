import { mediaPath, mediaSources } from "../../lib/media-path";
import type { FacebookPost } from "../../lib/facebook";
import type { Content, MediaUse, RichText } from "../../lib/content";
import { External, PrimaryAction, ScrollProgress, SectionEntrances, TopicTabs, WebsiteHeader } from "./website-controls";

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
  return <div className="public-site" id="top" tabIndex={-1}>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <WebsiteHeader header={header} name={organization} preview={preview} />
    <main id="main-content" tabIndex={-1}>
      <section className="social-strip" aria-label="Social updates" data-section="social">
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
      </section>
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
