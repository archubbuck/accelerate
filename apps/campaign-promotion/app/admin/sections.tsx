"use client";

import { Button } from "@acceleratorsdk/react/components";
import type { Community, Content, Destination, Participation, RecordStatus } from "../../lib/content";
import type { Asset } from "../../lib/store";
import { Collection, Field, MediaSelect, Multiline, RichField, SelectField } from "./editor-controls";

type Editor<K extends keyof Content> = { value: Content[K]; update: (content: Content[K]) => void };
type Assets = { assets: Asset[] };
const newRecord = () => ({ id: crypto.randomUUID(), status: "included" as RecordStatus });

function DestinationInput({ label, value, update, urlLabel }: {
  label: string; value: Destination; update: (destination: Destination) => void; urlLabel?: string;
}) {
  return <>
    <SelectField label={label} value={value.kind} options={[["top", "Top of page"], ["home", "Homepage"], ["external", "External website"]]}
      onChange={(selected) => update(selected === "external" ? { kind: "external", url: "" } : { kind: selected as "top" | "home" })} />
    {value.kind === "external" && <Field label={urlLabel ?? `${label} URL`} type="url" value={value.url} onChange={(url) => update({ kind: "external", url })} />}
  </>;
}

export function IdentityFields({ value, update, assets }: Editor<"identity"> & Assets) {
  return <>
    <div className="field-columns">
      <Field label="Website name" value={value.name} onChange={(name) => update({ ...value, name })} max={100} />
      <Field label="Organization name" value={value.organization} onChange={(organization) => update({ ...value, organization })} max={100} />
    </div>
    <Multiline label="Organization description" value={value.description} onChange={(description) => update({ ...value, description })} max={200} />
    {value.brand && <fieldset className="admin-group"><legend>Campaign colors</legend>
      {([["navy", "Ink"], ["paper", "Background"], ["coral", "Accent"]] as const).map(([key, label]) =>
        <Field key={key} label={label} value={value.brand![key]} max={7}
          onChange={(color) => update({ ...value, brand: { ...value.brand!, [key]: color } })} />
      )}
    </fieldset>}
    {!value.brand && <Button variant="outline" onClick={() => update({ ...value,
      brand: { navy: "#20253b", paper: "#fbf7ef", coral: "#ff8991" },
    })}>Set campaign colors</Button>}
    <MediaSelect label="Favicon" assets={assets} value={value.favicon} onChange={(favicon) => update({ ...value, favicon })} />
    <MediaSelect label="Default social image" assets={assets} value={value.shareImage} onChange={(shareImage) => update({ ...value, shareImage })} />
    <details><summary>Library logos</summary>
      <p className="admin-hint">The campaign header uses the primary logo when one is selected.</p>
      <MediaSelect label="Logo" assets={assets} value={value.logo} onChange={(logo) => update({ ...value, logo })} />
      <MediaSelect label="Alternate logo" assets={assets} value={value.alternateLogo} onChange={(alternateLogo) => update({ ...value, alternateLogo })} />
    </details>
  </>;
}

export function HeaderFields({ value, update }: Editor<"header">) {
  const contact = value.contact;
  const primary = value.primary;
  return <>
    <Field label="Disclosure" value={value.disclosure} onChange={(disclosure) => update({ ...value, disclosure })} max={220} />
    <fieldset className="admin-group"><legend>Contact</legend>
      <div className="field-columns">
        <Field label="Email address" type="email" value={contact?.email ?? ""}
          onChange={(email) => update({ ...value, contact: email ? { email, label: contact?.label || "" } : null })} />
        {contact && <Field label="Email display label" value={contact.label} onChange={(label) => update({ ...value, contact: { ...contact, label } })} max={80} />}
      </div>
    </fieldset>
    <fieldset className="admin-group"><legend>Navigation</legend>
      <Field label="Home link label" value={value.home.label} onChange={(label) => update({ ...value, home: { ...value.home, label } })} max={40} />
      <DestinationInput label="Home destination" value={value.home.destination}
        update={(destination) => update({ ...value, home: { ...value.home, destination } })} />
    </fieldset>
    <fieldset className="admin-group"><legend>Primary action</legend>
      {primary ? <>
        <Field label="Action label" value={primary.label} onChange={(label) => update({ ...value, primary: { ...primary, label } })} max={40} />
        <DestinationInput label="Action destination" value={primary.destination}
          urlLabel={primary.label.trim().toLowerCase() === "donate" ? "Donation link" : undefined}
          update={(destination) => update({ ...value, primary: { ...primary, destination } })} />
        {primary.destination.kind === "external" && <p className="admin-hint">Leave the link blank to hide this button.</p>}
        <Button variant="ghost" onClick={() => update({ ...value, primary: null })}>Remove action</Button>
      </> : <Button variant="outline" onClick={() => update({ ...value, primary: { label: "", destination: { kind: "home" } } })}>Add action</Button>}
    </fieldset>
    <fieldset className="admin-group"><legend>Social links</legend>
      {(["LinkedIn", "Facebook", "Instagram"] as const).map((platform) => {
        const item = value.socials.find((link) => link.platform === platform);
        return <div className="field-columns" key={platform}>
          <Field label={`${platform} URL`} type="url" value={item?.url ?? ""} onChange={(url) => {
            const rest = value.socials.filter((link) => link.platform !== platform);
            update({ ...value, socials: url ? [...rest, { platform, url, name: item?.name || "" }]
              .sort((a, b) => ["LinkedIn", "Facebook", "Instagram"].indexOf(a.platform) - ["LinkedIn", "Facebook", "Instagram"].indexOf(b.platform)) : rest });
          }} />
          {item && <Field label={`${platform} accessible name`} max={80} value={item.name}
            onChange={(name) => update({ ...value, socials: value.socials.map((link) => link.platform === platform ? { ...link, name } : link) })} />}
        </div>;
      })}
    </fieldset>
  </>;
}

export function SocialFields({ value, update, assets }: Editor<"socialStrip"> & Assets) {
  return <>
    <div className="field-columns">
      <Field label="Profile URL" value={value.profile ?? ""} type="url" onChange={(profile) => update({ ...value, profile: profile || null })} />
      <Field label="Profile link accessible name" value={value.profileLabel} max={80} onChange={(profileLabel) => update({ ...value, profileLabel })} />
    </div>
    <SelectField label="Featured announcement" value={value.featuredPostId ?? ""}
      options={[[ "", "Use the latest update" ], ...value.posts.filter(({ status }) => status === "included")
        .map(({ id, caption, date }): [string, string] => [id, caption.trim().slice(0, 80) || date])]}
      onChange={(id) => update({ ...value, featuredPostId: id || null })} />
    <Collection label="Social posts" records={value.posts} maximum={30} onChange={(posts) => update({ ...value, posts })}
      create={() => ({ ...newRecord(), author: "", date: new Date().toISOString().slice(0, 10), caption: "", url: "", photo: null, avatar: null })}
      title={(item) => item.caption || item.author} fields={(item, apply) => <>
        <Field label="Author" value={item.author} max={100} onChange={(author) => apply({ ...item, author })} />
        <Field label="Date" value={item.date} type="date" onChange={(date) => apply({ ...item, date })} />
        <Multiline label="Caption" value={item.caption} max={2000} onChange={(caption) => apply({ ...item, caption })} />
        <Field label="Post URL" value={item.url} type="url" onChange={(url) => apply({ ...item, url })} />
        <MediaSelect label="Avatar" assets={assets} value={item.avatar} onChange={(avatar) => apply({ ...item, avatar })} focal />
        <MediaSelect label="Post photo" assets={assets} value={item.photo} onChange={(photo) => apply({ ...item, photo })} focal />
      </>} />
    {value.posts.filter((post) => post.status === "included").length > 5 && <p className="admin-hint">The original homepage displays up to five included posts. The campaign homepage links to a full archive.</p>}
  </>;
}

export function AboutFields({ value, update, assets }: Editor<"about"> & Assets) {
  const campaign = value.campaign;
  return <>
    <fieldset className="admin-group"><legend>Campaign homepage</legend>
      {campaign ? <>
        <Field label="Office and district" value={campaign.office} max={120}
          onChange={(office) => update({ ...value, campaign: { ...campaign, office } })} />
        <Field label="Tagline" value={campaign.tagline} max={120}
          onChange={(tagline) => update({ ...value, campaign: { ...campaign, tagline } })} />
        <Multiline label="Hero introduction" value={campaign.introduction} max={400}
          onChange={(introduction) => update({ ...value, campaign: { ...campaign, introduction } })} />
        {([["aboutLink", "Biography link"], ["issuesLink", "Issues link"], ["updatesLink", "Updates link"]] as const).map(([key, label]) =>
          <Field key={key} label={label} value={campaign[key]} max={40}
            onChange={(text) => update({ ...value, campaign: { ...campaign, [key]: text } })} />
        )}
        <MediaSelect label="Campaign poster" assets={assets} value={campaign.poster}
          onChange={(poster) => update({ ...value, campaign: { ...campaign, poster } })} />
      </> : <Button variant="outline" onClick={() => update({ ...value, campaign: {
        office: "", tagline: "", introduction: "", aboutLink: "About", issuesLink: "Issues", updatesLink: "Updates", poster: null,
      } })}>Use campaign homepage</Button>}
    </fieldset>
    <div className="field-columns">
      <Field label="Eyebrow" value={value.eyebrow} onChange={(eyebrow) => update({ ...value, eyebrow })} max={24} />
      <Field label="Eyebrow emphasis" value={value.emphasis} onChange={(emphasis) => update({ ...value, emphasis })} max={75} />
    </div>
    <Field label="About heading" value={value.heading} onChange={(heading) => update({ ...value, heading })} max={100} />
    <RichField label="Biography" value={value.bio} onChange={(bio) => update({ ...value, bio })} />
    <MediaSelect label="Portrait" assets={assets} value={value.portrait} focal onChange={(portrait) => update({ ...value, portrait })} />
    <Field label="Commitments heading" value={value.commitmentTitle} onChange={(commitmentTitle) => update({ ...value, commitmentTitle })} max={90} />
    <Collection label="Commitments" records={value.commitments} maximum={24}
      onChange={(commitments) => update({ ...value, commitments })} create={() => ({ ...newRecord(), text: "" })}
      title={(item) => item.text}
      fields={(item, apply) => <Multiline label="Commitment text" value={item.text} max={300} onChange={(text) => apply({ ...item, text })} />} />
  </>;
}

export function CommunityFields({ value, update, assets }: Editor<"about"> & Assets) {
  const campaign = value.campaign;
  if (!campaign) return <p>Enable the campaign homepage in About to manage this section.</p>;
  const community = campaign.community ?? { photo: null, headline: "", story: "", linkLabel: "", linkUrl: null };
  function edit(patch: Partial<Community>) {
    update({ ...value, campaign: { ...campaign!, community: { ...community, ...patch } } });
  }
  return <>
    <p className="admin-hint">Leave the story blank to hide this section from the homepage.</p>
    <MediaSelect label="Community photo" assets={assets} value={community.photo} focal
      onChange={(photo) => edit({ photo })} />
    <Field label="Headline" value={community.headline} max={120} onChange={(headline) => edit({ headline })} />
    <Multiline label="Story" value={community.story} max={3000} rows={6} onChange={(story) => edit({ story })} />
    <Field label="Link label" value={community.linkLabel} max={80} onChange={(linkLabel) => edit({ linkLabel })} />
    <Field label="Link address" value={community.linkUrl ?? ""} max={2048}
      placeholder="/issues or https://example.org/story" onChange={(linkUrl) => edit({ linkUrl: linkUrl.trim() || null })} />
  </>;
}

export function ParticipationFields({ value, update }: Editor<"about">) {
  const campaign = value.campaign;
  if (!campaign) return <p>Enable the campaign homepage in About to manage participation.</p>;
  const participation = campaign.participation ?? { volunteer: null, voterResources: [], events: [] };
  function edit(patch: Partial<Participation>) {
    update({ ...value, campaign: { ...campaign!, participation: { ...participation, ...patch } } });
  }
  return <>
    <fieldset className="admin-group"><legend>Volunteer signup</legend>
      <Field label="Volunteer form URL" type="url" value={participation.volunteer ?? ""}
        onChange={(volunteer) => edit({ volunteer: volunteer || null })} />
      <p className="admin-hint">Link to the campaign’s approved signup form.</p>
    </fieldset>
    <fieldset className="admin-group"><legend>Voter information</legend>
      {participation.voterResources.map((resource, index) => <div className="field-columns" key={index}>
        <Field label={`Resource ${index + 1} label`} value={resource.label} max={80}
          onChange={(label) => edit({ voterResources: participation.voterResources.map((item, position) =>
            index === position ? { ...item, label } : item) })} />
        <Field label={`Resource ${index + 1} URL`} type="url" value={resource.url}
          onChange={(url) => edit({ voterResources: participation.voterResources.map((item, position) =>
            index === position ? { ...item, url } : item) })} />
        <Button variant="ghost" onClick={() => edit({ voterResources: participation.voterResources.filter((_, position) => position !== index) })}>
          Remove resource {index + 1}
        </Button>
      </div>)}
      <Button variant="outline" disabled={participation.voterResources.length >= 6}
        onClick={() => edit({ voterResources: [...participation.voterResources, { label: "", url: "" }] })}>Add voter resource</Button>
    </fieldset>
    <Collection label="Events" records={participation.events} maximum={24} onChange={(events) => edit({ events })}
      create={() => ({ ...newRecord(), status: "draft", title: "", location: "", description: "", start: "", end: "", rsvp: null })}
      title={(event) => event.title} fields={(event, apply) => <>
        <Field label="Event title" value={event.title} max={100} onChange={(title) => apply({ ...event, title })} />
        <Field label="Location" value={event.location} max={200} onChange={(location) => apply({ ...event, location })} />
        <Multiline label="Description" value={event.description} max={600} onChange={(description) => apply({ ...event, description })} />
        <Field label="Start date or time" value={event.start} placeholder="2027-01-15 or 2027-01-15T18:00-05:00"
          onChange={(start) => apply({ ...event, start })} />
        <Field label="End date or time" value={event.end} placeholder="Optional. Use the same format as the start."
          onChange={(end) => apply({ ...event, end })} />
        <Field label="RSVP URL" type="url" value={event.rsvp ?? ""} onChange={(rsvp) => apply({ ...event, rsvp: rsvp || null })} />
      </>} />
  </>;
}

export function TopicsFields({ value, update }: Editor<"topics">) {
  return <>
    <Field label="Topics eyebrow" value={value.eyebrow} onChange={(eyebrow) => update({ ...value, eyebrow })} max={100} />
    <Field label="Topics heading" value={value.heading} onChange={(heading) => update({ ...value, heading })} max={100} />
    <Collection label="Topics" records={value.items} maximum={12} onChange={(items) => update({ ...value, items })}
      create={() => ({ ...newRecord(), label: "", body: [] })} title={(item) => item.label} fields={(item, apply) => <>
        <Field label="Tab label" value={item.label} max={60} onChange={(label) => apply({ ...item, label })} />
        <Multiline label="Homepage summary" value={item.summary ?? ""} max={320}
          onChange={(summary) => apply({ ...item, summary })} />
        <RichField label="Tab content" value={item.body} onChange={(body) => apply({ ...item, body })} />
      </>} />
  </>;
}

export function SeoFields({ value, update, assets }: Editor<"seo"> & Assets) {
  return <>{(["defaults", "home"] as const).map((group) => {
    const seo = value[group];
    function set(patch: Partial<typeof seo>) { update({ ...value, [group]: { ...seo, ...patch } }); }
    return <fieldset className="admin-group" key={group}><legend>{group === "defaults" ? "Site defaults" : "Home overrides"}</legend>
      <Field label="Page title" value={seo.title} max={80} onChange={(title) => set({ title })} />
      <Multiline label="Meta description" value={seo.description} max={320} onChange={(description) => set({ description })} />
      <Field label="Canonical URL" type="url" value={seo.canonical ?? ""} onChange={(canonical) => set({ canonical: canonical || null })} />
      <Field label="Social title" value={seo.shareTitle} max={100} onChange={(shareTitle) => set({ shareTitle })} />
      <Multiline label="Social description" value={seo.shareDescription} max={300} onChange={(shareDescription) => set({ shareDescription })} />
      <MediaSelect label="Social image" assets={assets} value={seo.image} onChange={(image) => set({ image })} />
      <SelectField label="Search indexing" value={seo.index === null ? "inherit" : String(seo.index)}
        options={[["inherit", "Inherit"], ["true", "Allow indexing"], ["false", "Exclude from search"]]}
        onChange={(next) => set({ index: next === "inherit" ? null : next === "true" })} />
    </fieldset>;
  })}</>;
}
