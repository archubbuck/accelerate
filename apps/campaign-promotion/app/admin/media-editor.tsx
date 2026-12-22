"use client";

import { useState, type FormEvent } from "react";
import { Button, DataTable } from "@acceleratorsdk/react/components";
import type { Asset, Workspace } from "../../lib/store";
import { mediaPath } from "../../lib/media-path";
import { Drawer, Field, SelectField } from "./editor-controls";
import { send } from "./client";

export function MediaEditor({ assets, receive }: { assets: Asset[]; receive: (next: Workspace, message: string) => void }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("active");
  const [editor, setEditor] = useState<{ mode: "upload" | "replace" | "metadata" | "archive"; asset?: Asset } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const shown = assets.filter((item) =>
    (filter === "all" || (filter === "archived") === item.archived)
    && `${item.title} ${item.description}`.toLowerCase().includes(query.toLowerCase()));
  function open(mode: NonNullable<typeof editor>["mode"], asset?: Asset) {
    setError("");
    setEditor({ mode, asset });
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busy) return;
    setBusy(true);
    setError("");
    const fields = new FormData(event.currentTarget);
    try {
      let body: unknown = fields;
      if (editor.mode === "replace" && editor.asset) fields.set("previous", editor.asset.id);
      if (editor.mode === "archive") body = { type: "archive", id: editor.asset?.id };
      if (editor.mode === "metadata") body = {
        type: "editMedia", id: editor.asset?.id, title: fields.get("title"), alt: fields.get("alt"), description: fields.get("description"),
      };
      const next = await send<Workspace>(body);
      receive(next, editor.mode === "replace" ? "Replacement uploaded. Select the new version in the editor to use it." : "Media library updated.");
      setEditor(null);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not update media.");
    } finally {
      setBusy(false);
    }
  }
  return <div className="admin-stack">
    <div className="admin-actions"><Button onClick={() => open("upload")}>Upload image</Button></div>
    <div className="field-columns">
      <Field label="Search media" type="search" value={query} onChange={setQuery} />
      <SelectField label="Media status" value={filter} onChange={setFilter} options={[["active", "Available"], ["archived", "Archived"], ["all", "All"]]} />
    </div>
    <div className="admin-table-wrap"><DataTable caption="Media" hideCaption>
      <thead><tr><th scope="col">Image</th><th scope="col">Details</th><th scope="col">Actions</th></tr></thead>
      <tbody>{shown.length ? shown.map((item) => <tr key={item.id}>
        <td><img className="asset-thumb" src={mediaPath(item.id, 320)} alt="" /></td>
        <th scope="row">{item.title}<small>{item.width} × {item.height}{item.archived ? " · Archived" : ""}</small></th>
        <td>{!item.archived && <div className="admin-actions">
          <Button variant="ghost" onClick={() => open("metadata", item)}>Edit</Button>
          <Button variant="ghost" onClick={() => open("replace", item)}>Replace</Button>
          <Button variant="ghost" onClick={() => open("archive", item)}>Archive</Button>
        </div>}</td>
      </tr>) : <tr><td colSpan={3}>No matching images.</td></tr>}</tbody>
    </DataTable></div>
    {editor && <Drawer title={{ upload: "Upload image", replace: "Replace image", metadata: "Edit image details", archive: "Archive image" }[editor.mode]}
      onClose={() => { if (!busy) setEditor(null); }}>
      <form className="admin-stack" onSubmit={submit}>
        {editor.mode === "archive" ? <p>Archive {editor.asset?.title} from the media picker?</p> : <>
          {editor.mode !== "metadata" && <label className="admin-field">Image<input name="file" type="file" aria-label="Image" accept="image/png,image/jpeg,image/webp,image/avif" required />
            <small>Up to 3.5 MB.</small></label>}
          <label className="admin-field">Media title<input name="title" required maxLength={120} defaultValue={editor.asset?.title} /></label>
          <label className="admin-field">Default alternative text<input name="alt" maxLength={240} defaultValue={editor.asset?.alt} /></label>
          <label className="admin-field">Media description<textarea name="description" maxLength={500} defaultValue={editor.asset?.description} /></label>
        </>}
        {error && <p className="admin-error" role="alert">{error}</p>}
        <Button type="submit" disabled={busy}>{editor.mode === "archive" ? "Confirm archive" : "Save image"}</Button>
      </form>
    </Drawer>}
  </div>;
}
