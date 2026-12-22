"use client";

import { Button } from "@acceleratorsdk/react/components";
import type { Content, Destination, RecordStatus } from "../../lib/content";
import type { Asset } from "../../lib/store";
import { Collection, Field, MediaSelect, Multiline, RichField, SelectField } from "./editor-controls";

type Editor<K extends keyof Content> = { value: Content[K]; update: (content: Content[K]) => void };
type Assets = { assets: Asset[] };
const newRecord = () => ({ id: crypto.randomUUID(), status: "included" as RecordStatus });

function DestinationInput({ label, value, update }: { label: string; value: Destination; update: (destination: Destination) => void }) {
  return <>
    <SelectField label={label} value={value.kind} options={[["top", "Top of page"], ["home", "Homepage"], ["external", "External website"]]}
      onChange={(selected) => update(selected === "external" ? { kind: "external", url: "" } : { kind: selected as "top" | "home" })} />
    {value.kind === "external" && <Field label={`${label} URL`} type="url" value={value.url} onChange={(url) => update({ kind: "external", url })} />}
  </>;
}

export function IdentityFields({ value, update, assets }: Editor<"identity"> & Assets) {
  return <>
    <div className="field-columns">
      <Field label="Website name" value={value.name} onChange={(name) => update({ ...value, name })} max={100} />
      <Field label="Organization name" value={value.organization} onChange={(organization) => update({ ...value, organization })} max={100} />
    </div>
    <Multiline label="Organization description" value={value.description} onChange={(description) => update({ ...value, description })} max={200} />
    <MediaSelect label="Favicon" assets={assets} value={value.favicon} onChange={(favicon) => update({ ...value, favicon })} />
    <MediaSelect label="Default social image" assets={assets} value={value.shareImage} onChange={(shareImage) => update({ ...value, shareImage })} />
    <details><summary>Library logos</summary>
      <p className="admin-hint">These logos are available in the media library. The public header has no logo slot.</p>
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
          update={(destination) => update({ ...value, primary: { ...primary, destination } })} />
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
    {value.posts.filter((post) => post.status === "included").length > 5 && <p className="admin-hint">The site displays the first five included posts in display order.</p>}
  </>;
}

export function AboutFields({ value, update, assets }: Editor<"about"> & Assets) {
  return <>
    <div className="field-columns">
      <Field label="Eyebrow" value={value.eyebrow} onChange={(eyebrow) => update({ ...value, eyebrow })} max={24} />
      <Field label="Eyebrow emphasis" value={value.emphasis} onChange={(emphasis) => update({ ...value, emphasis })} max={75} />
    </div>
    <Field label="About heading" value={value.heading} onChange={(heading) => update({ ...value, heading })} max={100} />
    <RichField label="Biography" value={value.bio} onChange={(bio) => update({ ...value, bio })} />
    <MediaSelect label="Portrait" assets={assets} value={value.portrait} onChange={(portrait) => update({ ...value, portrait })} />
    <Field label="Commitments heading" value={value.commitmentTitle} onChange={(commitmentTitle) => update({ ...value, commitmentTitle })} max={90} />
    <Collection label="Commitments" records={value.commitments} maximum={24}
      onChange={(commitments) => update({ ...value, commitments })} create={() => ({ ...newRecord(), text: "" })}
      title={(item) => item.text}
      fields={(item, apply) => <Multiline label="Commitment text" value={item.text} max={300} onChange={(text) => apply({ ...item, text })} />} />
  </>;
}

export function TopicsFields({ value, update }: Editor<"topics">) {
  return <>
    <Field label="Topics eyebrow" value={value.eyebrow} onChange={(eyebrow) => update({ ...value, eyebrow })} max={100} />
    <Field label="Topics heading" value={value.heading} onChange={(heading) => update({ ...value, heading })} max={100} />
    <Collection label="Topics" records={value.items} maximum={12} onChange={(items) => update({ ...value, items })}
      create={() => ({ ...newRecord(), label: "", body: [] })} title={(item) => item.label} fields={(item, apply) => <>
        <Field label="Tab label" value={item.label} max={60} onChange={(label) => apply({ ...item, label })} />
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
