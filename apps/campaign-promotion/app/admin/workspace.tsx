"use client";

import { useEffect, useRef, useState, type ReactNode, type FormEvent } from "react";
import { Button, DataTable } from "@acceleratorsdk/react/components";
import { type Content } from "../../lib/content";
import type { Role, Workspace } from "../../lib/store";
import { send } from "./client";
import { Drawer } from "./editor-controls";
import { AboutFields, HeaderFields, IdentityFields, SeoFields, SocialFields, TopicsFields } from "./sections";
import { MediaEditor } from "./media-editor";

type Area = "Overview" | "Identity" | "Header" | "Social updates" | "About" | "Topics" | "Media" | "SEO" | "Publishing" | "Users";
const groups = [
  ["Site", ["Overview", "Identity", "Header"]],
  ["Home page", ["Social updates", "About", "Topics"]],
  ["Workspace", ["Media", "SEO", "Publishing", "Users"]],
] as const satisfies ReadonlyArray<readonly [string, readonly Area[]]>;
const sizes = [[1440, "Desktop"], [820, "Tablet"], [390, "Phone"], [320, "Small phone"]] as const;
type Dialog = { kind: "publish" | "reload" } | { kind: "restore" | "revoke"; id: string };
const editable: Area[] = ["Identity", "Header", "Social updates", "About", "Topics", "SEO"];

export function Dashboard({ initial, role, username }: { initial: Workspace; role: Role; username: string }) {
  const [state, setState] = useState(initial);
  const [draft, setDraft] = useState(initial.draft);
  const [area, setArea] = useState<Area>("Overview");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [preview, setPreview] = useState(false);
  const [width, setWidth] = useState<number>(390);
  const [userDrawer, setUserDrawer] = useState<"addEditor" | "changePassword" | null>(null);
  const publishKey = useRef<string | null>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(state.draft);
  const live = state.revisions.find(({ id }) => id === state.live);

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function edit<K extends keyof Content>(key: K, value: Content[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function select(next: Area) {
    setArea(next);
    setError("");
    setNotice("");
  }

  async function run(body: unknown, message: string, replaceDraft = false) {
    if (busy) return false;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const next = await send<Workspace>(body, body === null ? "GET" : "POST");
      setState(next);
      if (replaceDraft) setDraft(next.draft);
      setNotice(message);
      return true;
    } catch (error) {
      setError(error instanceof Error ? error.message : "The update failed.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    const saved = await run({ type: "save", expected: state.draftVersion, content: draft }, "Draft saved.", true);
    if (saved) publishKey.current = null;
    return saved;
  }

  async function openPreview() {
    if (!dirty || await save()) setPreview(true);
  }

  async function confirm() {
    const active = dialog;
    setDialog(null);
    if (!active) return;
    if (active.kind === "publish") {
      publishKey.current ??= crypto.randomUUID();
      if (await run({ type: "publish", expected: state.draftVersion, live: state.live, key: publishKey.current }, "Published. The live site is up to date.")) {
        publishKey.current = null;
      }
    } else if (active.kind === "restore") {
      if (await run({ type: "restore", expected: state.draftVersion, revision: active.id }, "Restored to draft. Publish to update the live site.", true)) {
        publishKey.current = null;
      }
    } else if (active.kind === "revoke") {
      await run({ type: "revokeEditor", username: active.id }, "Editor access revoked.");
    } else {
      if (await run(null, "Workspace reloaded.", true)) publishKey.current = null;
    }
  }

  async function logOut() {
    if (dirty && !window.confirm("Sign out and discard unsaved edits?")) return;
    await send({ type: "logout" });
    window.location.assign("/admin/login");
  }

  async function updateUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!userDrawer) return;
    const form = new FormData(event.currentTarget);
    const success = await run({ type: userDrawer, username: form.get("username"), password: form.get("password") },
      userDrawer === "addEditor" ? "Editor added." : "Password changed.");
    if (success) setUserDrawer(null);
  }

  let panel: ReactNode;
  switch (area) {
    case "Identity":
      panel = <IdentityFields value={draft.identity} update={(value) => edit("identity", value)} assets={state.assets} />;
      break;
    case "Header":
      panel = <HeaderFields value={draft.header} update={(value) => edit("header", value)} />;
      break;
    case "Social updates":
      panel = <SocialFields value={draft.socialStrip} update={(value) => edit("socialStrip", value)} assets={state.assets} />;
      break;
    case "About":
      panel = <AboutFields value={draft.about} update={(value) => edit("about", value)} assets={state.assets} />;
      break;
    case "Topics":
      panel = <TopicsFields value={draft.topics} update={(value) => edit("topics", value)} />;
      break;
    case "SEO":
      panel = <SeoFields value={draft.seo} update={(value) => edit("seo", value)} assets={state.assets} />;
      break;
    case "Media":
      panel = <MediaEditor assets={state.assets} receive={(next, message) => { setState(next); setNotice(message); }} />;
      break;
    case "Publishing":
      panel = <>
        <div className="admin-actions">
          <Button variant="outline" disabled={busy} onClick={openPreview}>Preview draft</Button>
          {role === "owner" && <Button disabled={busy || dirty} onClick={() => setDialog({ kind: "publish" })}>Publish draft</Button>}
          {dirty && <Button disabled={busy} onClick={save}>Save draft</Button>}
        </div>
        {dirty && <p className="admin-hint">Save pending edits before publishing.</p>}
        <h2>Revision history</h2>
        <div className="admin-table-wrap"><DataTable caption="Revision history" hideCaption>
          <thead><tr><th scope="col">Revision</th><th scope="col">Published</th><th scope="col">By</th><th scope="col">Actions</th></tr></thead>
          <tbody>{state.revisions.length ? state.revisions.map((revision) => (
            <tr key={revision.id}>
              <th scope="row">{revision.sequence}{revision.id === state.live ? " · Live" : ""}</th>
              <td>{new Date(revision.at).toLocaleString("en-US", { timeZone: "UTC" })}</td><td>{revision.by}</td>
              <td>{role === "owner" && <Button variant="ghost" disabled={busy} onClick={() => setDialog({ kind: "restore", id: revision.id })}>Restore to draft</Button>}</td>
            </tr>
          )) : <tr><td colSpan={4}>No published revisions.</td></tr>}</tbody>
        </DataTable></div>
      </>;
      break;
    case "Users":
      panel = <>
        <div className="admin-actions">
          <Button onClick={() => setUserDrawer("addEditor")}>Add editor</Button>
          <Button variant="outline" onClick={() => setUserDrawer("changePassword")}>Change password</Button>
        </div>
        <div className="admin-table-wrap"><DataTable caption="Workspace users" hideCaption>
          <thead><tr><th scope="col">Username</th><th scope="col">Role</th><th scope="col">Actions</th></tr></thead>
          <tbody>{state.accounts.map((account) => <tr key={account.username}>
            <th scope="row">{account.username}</th><td>{account.role}</td>
            <td>{account.role === "editor" && <Button variant="ghost" onClick={() => setDialog({ kind: "revoke", id: account.username })}>Revoke access</Button>}</td>
          </tr>)}</tbody>
        </DataTable></div>
      </>;
      break;
    default:
      panel = <>
        <dl className="site-status">
          <div><dt>Published site</dt><dd>{live ? `Revision ${live.sequence}` : "Awaiting first publication"}</dd></div>
          <div><dt>Saved draft</dt><dd>Version {state.draftVersion}</dd></div>
        </dl>
        <div className="admin-actions">
          <Button onClick={() => select("About")}>Edit homepage</Button>
          <Button variant="outline" disabled={busy} onClick={openPreview}>Preview draft</Button>
          {role === "editor" && <Button variant="outline" onClick={() => setUserDrawer("changePassword")}>Change password</Button>}
        </div>
        {state.audit.length > 0 && <div><h2>Recent activity</h2>
          <ul className="activity-list">{state.audit.map((item, index) => <li key={`${item.at}-${index}`}>
            <span>{item.action} · {item.by}</span><time dateTime={item.at}>{new Date(item.at).toLocaleDateString("en-US", { timeZone: "UTC" })}</time>
          </li>)}</ul>
        </div>}
      </>;
  }

  return <div className="acc-theme workspace-theme">
    <header className="workspace-top">
      <a href="/admin" className="workspace-brand">Campaign Promotion</a>
      <span className="workspace-site">{state.draft.identity.organization || "New website"}</span>
      <div className="admin-actions"><a href="/" target="_blank" rel="noopener" className="admin-link">Public site ↗</a>
        <Button variant="ghost" onClick={() => void logOut().catch(() => setError("Could not sign out."))}>Sign out</Button>
      </div>
    </header>
    <div className="workspace-layout">
      <nav aria-label="Workspace navigation" className="workspace-nav">
        <label className="admin-field mobile-workspace-nav">Workspace section
          <select value={area} onChange={(event) => select(event.target.value as Area)}>
            {groups.map(([label, items]) => <optgroup label={label} key={label}>{items.filter((item) => item !== "Users" || role === "owner")
              .map((item) => <option key={item}>{item}</option>)}</optgroup>)}
          </select>
        </label>
        {groups.map(([label, items]) => <div key={label} className="workspace-nav-group">
          <p>{label}</p>
          {items.filter((item) => item !== "Users" || role === "owner").map((item) => <button key={item} type="button"
            aria-current={area === item ? "page" : undefined} onClick={() => select(item)}>{item}</button>)}
        </div>)}
        <small className="workspace-user">{username} · {role}</small>
      </nav>
      <main className="workspace-main">
        <div className="workspace-title"><h1>{area}</h1>
          {editable.includes(area) && <div className="admin-actions">
            <Button variant="outline" disabled={busy} onClick={openPreview}>Preview</Button>
            <Button disabled={!dirty || busy} onClick={save}>Save draft</Button>
          </div>}
        </div>
        {error && <div className="admin-error" role="alert">{error} <Button variant="ghost" onClick={() => dirty ? setDialog({ kind: "reload" }) : run(null, "Workspace reloaded.", true)}>Reload</Button></div>}
        {notice && <p className="admin-notice" role="status">{notice}</p>}
        <div className="admin-stack">{panel}</div>
      </main>
    </div>
    {preview && <Drawer title="Draft preview" onClose={() => setPreview(false)}>
      <div className="admin-actions preview-sizes">
        {sizes.map(([px, name]) => <Button key={px} variant={width === px ? "primary" : "outline"}
          aria-pressed={width === px} onClick={() => setWidth(px)}>{name}</Button>)}
        <a className="admin-link" href="/admin/preview" target="_blank" rel="noopener">Open full preview ↗</a>
      </div>
      <div className="preview-stage">
        <iframe title="Saved website draft" src="/admin/preview" style={{ width }} />
      </div>
    </Drawer>}
    {dialog && <Drawer title={{ publish: "Publish draft", restore: "Restore revision", reload: "Reload workspace", revoke: "Revoke editor" }[dialog.kind]} onClose={() => setDialog(null)}>
      <p>{{ publish: "Make the saved draft visible on the public website?", restore: "Replace the current draft with this revision? The public site updates after you publish.", reload: "Discard local unsaved edits and load the current saved draft?", revoke: "Remove this editor’s access to the workspace?" }[dialog.kind]}</p>
      <Button onClick={confirm}>Confirm</Button>
    </Drawer>}
    {userDrawer && <Drawer title={userDrawer === "addEditor" ? "Add editor" : "Change password"} onClose={() => { if (!busy) setUserDrawer(null); }}>
      <form className="admin-stack" onSubmit={updateUser}>
        {userDrawer === "addEditor" && <label className="admin-field">Username<input name="username" required minLength={2} maxLength={80} /></label>}
        <label className="admin-field">Password<input name="password" type="password" autoComplete="new-password" required minLength={16} maxLength={256} /></label>
        {error && <p className="admin-error" role="alert">{error}</p>}
        <Button type="submit" disabled={busy}>{userDrawer === "addEditor" ? "Create editor" : "Save password"}</Button>
      </form>
    </Drawer>}
  </div>;
}
