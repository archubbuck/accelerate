"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { hrefFor, type Content } from "../../lib/content";

export function External({ href, children, label, className }: { href: string; children: ReactNode; label?: string; className?: string }) {
  return <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className={className}>{children}</a>;
}

export function PrimaryAction({ action, preview }: { action: Content["header"]["primary"]; preview: boolean }) {
  if (!action || (action.destination.kind === "external" && !action.destination.url.trim())) return null;
  const href = hrefFor(action.destination, preview);
  return action.destination.kind === "external"
    ? <External href={href} className="public-action">{action.label}</External>
    : <a href={href} className="public-action">{action.label}</a>;
}

function platformIcon(platform: Content["header"]["socials"][number]["platform"]) {
  if (platform === "LinkedIn") return <span aria-hidden="true" className="network-in" />;
  if (platform === "Facebook") return <span aria-hidden="true" className="network-f">f</span>;
  return <span aria-hidden="true" className="network-instagram" />;
}

export function Utilities({ header, emailIcon = false }: { header: Content["header"]; emailIcon?: boolean }) {
  const { contact, socials } = header;
  return <>
    {contact && !emailIcon && <a className="utility-email" href={`mailto:${contact.email}`}>{contact.label || contact.email}</a>}
    {(socials.length > 0 || (emailIcon && contact)) && <ul className="utility-social">
      {emailIcon && contact && <li><a href={`mailto:${contact.email}`} aria-label="Email the campaign">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
          <rect x="2" y="4" width="20" height="16" rx="2" />
          <path d="m3 6 9 7 9-7" />
        </svg>
      </a></li>}
      {socials.map(({ platform, url, name }) => (
        <li key={platform}><External href={url} label={name || platform}>{platformIcon(platform)}</External></li>
      ))}
    </ul>}
  </>;
}

export function WebsiteHeader({ header, name, preview }: { header: Content["header"]; name: string; preview: boolean }) {
  const [sticky, setSticky] = useState(false);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const navId = useId();
  useEffect(() => {
    const update = () => setSticky(window.scrollY >= 100);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  function dismiss(event: KeyboardEvent) {
    if (event.key === "Escape" && open) {
      setOpen(false);
      button.current?.focus();
    }
  }
  const home = hrefFor(header.home.destination, preview);
  return <header className="website-header">
    <div className="desktop-header">
      <div className="utility-bar">
        <div className="site-container utility-grid">
          <strong>{header.disclosure}</strong><Utilities header={header} />
        </div>
      </div>
      <div className="desktop-nav-space">
        <div className={`desktop-nav${sticky ? " is-sticky" : ""}`}>
          <nav className="site-container nav-layout" aria-label="Main navigation">
            <a href={home}>{header.home.label}</a>
            <PrimaryAction action={header.primary} preview={preview} />
          </nav>
        </div>
      </div>
    </div>
    <div className="mobile-header" onKeyDown={dismiss}>
      <div className="mobile-bar">
        <span>{name}</span>
        <button ref={button} type="button" className="menu-toggle"
          aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} aria-controls={navId}
          onClick={() => setOpen(!open)}>
          {open ? <span aria-hidden="true" className="menu-close">×</span> : <span aria-hidden="true" className="menu-hamburger" />}
        </button>
      </div>
      <nav id={navId} hidden={!open} className="mobile-nav" aria-label="Main navigation">
        <a href={home} onClick={() => { setOpen(false); button.current?.focus(); }}>{header.home.label}</a>
        {(header.contact || header.socials.length > 0 || header.disclosure) && <details>
          <summary>Contact and information</summary>
          {header.disclosure && <p>{header.disclosure}</p>}
          <Utilities header={header} />
        </details>}
      </nav>
    </div>
  </header>;
}

export function CampaignNavigation({ header, preview, name, wordmark, links, home, accountBar }: {
  header: Content["header"]; preview: boolean; name: string; wordmark: ReactNode;
  links: { href: string; label: string }[]; home?: string; accountBar?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const navId = useId();
  return <header className="campaign-header" onKeyDown={(event) => {
    if (event.key !== "Escape" || !open) return;
    setOpen(false);
    button.current?.focus();
  }}>
    {accountBar}
    <div className="site-container campaign-header-row">
      <a className="campaign-wordmark" aria-label={name} href={home ?? hrefFor(header.home.destination, preview)}>{wordmark}</a>
      <nav id={navId} className="campaign-nav" data-open={open} aria-label="Main navigation">
        {links.map(({ href, label }) => <a key={href} href={href} onClick={() => setOpen(false)}>{label}</a>)}
      </nav>
      <PrimaryAction action={header.primary} preview={preview} />
      {links.length > 0 && <button ref={button} type="button" className="campaign-menu"
        aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} aria-controls={navId}
        onClick={() => setOpen(!open)}>
        <span aria-hidden="true">{open ? "×" : "☰"}</span>
      </button>}
    </div>
  </header>;
}

export function TopicTabs({ topics, panels }: { topics: Content["topics"]["items"]; panels: ReactNode[] }) {
  const id = useId();
  const [active, setActive] = useState(0);
  const controls = useRef<Array<HTMLButtonElement | null>>([]);
  function move(event: KeyboardEvent, index: number) {
    let next: number;
    switch (event.key) {
      case "ArrowLeft": next = (index + topics.length - 1) % topics.length; break;
      case "ArrowRight": next = (index + 1) % topics.length; break;
      case "Home": next = 0; break;
      case "End": next = topics.length - 1; break;
      default: return;
    }
    event.preventDefault();
    setActive(next);
    controls.current[next]?.focus();
  }
  if (!topics.length) return null;
  return <>
    <div role="tablist" aria-label="Topics" className="topic-tabs">
      {topics.map((topic, index) => (
        <button key={topic.id} ref={(element) => { controls.current[index] = element; }}
          type="button" role="tab" id={`${id}-tab-${index}`} aria-controls={`${id}-panel-${index}`}
          aria-selected={active === index} tabIndex={active === index ? 0 : -1}
          onClick={() => setActive(index)} onKeyDown={(event) => move(event, index)}>
          {topic.label || "Untitled topic"}
        </button>
      ))}
    </div>
    {topics.map((topic, index) => <div key={topic.id} role="tabpanel" id={`${id}-panel-${index}`}
      aria-labelledby={`${id}-tab-${index}`} hidden={active !== index}
      tabIndex={0} className="topic-panel">{panels[index]}</div>)}
  </>;
}

export function ScrollProgress() {
  const [position, setPosition] = useState({ visible: false, percent: 0 });
  useEffect(() => {
    function update() {
      const max = document.documentElement.scrollHeight - innerHeight;
      setPosition({ visible: scrollY > 250, percent: max > 0 ? Math.min(100, scrollY / max * 100) : 0 });
    }
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    const layout = new ResizeObserver(update);
    layout.observe(document.documentElement);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      layout.disconnect();
    };
  }, []);
  return <button type="button" aria-label="Back to top" className="scroll-progress"
    hidden={!position.visible}
    style={{ background: `conic-gradient(#ff8892 ${position.percent}%, #f2d8df 0)` }}
    onClick={() => {
      document.getElementById("top")?.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    }}><span aria-hidden="true" /></button>;
}


export function SectionEntrances() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        entry.target.animate(
          [{ opacity: 0, transform: "translateY(24px)" }, { opacity: 1, transform: "translateY(0)" }],
          { duration: 700, easing: "ease-out" },
        );
      }
    });
    document.querySelectorAll("[data-reveal]").forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);
  return null;
}
