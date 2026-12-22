"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button, DataTable } from "@acceleratorsdk/react/components";
import { type MediaUse, type RecordStatus, type RichText } from "../../lib/content";
import { mediaPath } from "../../lib/media-path";
import type { Asset } from "../../lib/store";

export function Field({ label, value, onChange, type = "text", placeholder, max }: {
  label: string; value: string; onChange: (value: string) => void; type?: string; placeholder?: string; max?: number;
}) {
  return <label className="admin-field">{label}<input value={value} onChange={(e) => onChange(e.target.value)} type={type} placeholder={placeholder} maxLength={max} /></label>;
}

export function Multiline({ label, value, onChange, max, rows = 4 }: {
  label: string; value: string; onChange: (value: string) => void; max?: number; rows?: number;
}) {
  return <label className="admin-field">{label}<textarea value={value} onChange={(e) => onChange(e.target.value)} rows={rows} maxLength={max} /></label>;
}

export function SelectField({ label, value, options, onChange }: {
  label: string; value: string; options: ReadonlyArray<readonly [string, string]>; onChange: (value: string) => void;
}) {
  return <label className="admin-field">{label}<select value={value} onChange={(e) => onChange(e.target.value)}>
    {options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
  </select></label>;
}

export function RichField({ label, value, onChange }: { label: string; value: RichText; onChange: (value: RichText) => void }) {
  function patch(paragraph: number, index: number, update: Partial<RichText[number][number]>) {
    onChange(value.map((spans, row) => row === paragraph ? spans.map((span, col) => col === index ? { ...span, ...update } : span) : spans));
  }
  return <fieldset className="admin-group rich-field">
    <legend>{label}</legend>
    {value.map((spans, row) => <div className="paragraph-edit" key={row}>
      {spans.map((span, index) => <div className="admin-stack" key={index}>
        <Multiline label={`Paragraph ${row + 1}${spans.length > 1 ? `, segment ${index + 1}` : ""}`} value={span.text} rows={3} onChange={(text) => patch(row, index, { text })} />
        <details><summary>Formatting and link</summary>
          <div className="field-columns">
            <SelectField label="Formatting" value={span.style} options={[["plain", "Plain"], ["strong", "Bold"], ["emphasis", "Italic"]]}
              onChange={(style) => patch(row, index, { style: style as typeof span.style })} />
            <Field label="Link URL" type="url" value={span.href ?? ""} onChange={(href) => patch(row, index, { href: href || undefined })} />
          </div>
          {spans.length > 1 && <Button variant="ghost" onClick={() => onChange(value.map((p, i) => i === row ? p.filter((_, j) => j !== index) : p))}>Remove segment</Button>}
        </details>
      </div>)}
      <div className="admin-actions">
        <Button variant="outline" onClick={() => onChange(value.map((p, i) => i === row ? [...p, { text: "", style: "plain" }] : p))}>Add segment</Button>
        <Button variant="ghost" onClick={() => onChange(value.filter((_, i) => i !== row))}>Remove paragraph</Button>
      </div>
    </div>)}
    <Button variant="outline" onClick={() => onChange([...value, [{ text: "", style: "plain" }]])}>Add paragraph</Button>
  </fieldset>;
}

export function MediaSelect({ label, assets, value, onChange, focal = false }: {
  label: string; assets: Asset[]; value: MediaUse | null; onChange: (value: MediaUse | null) => void; focal?: boolean;
}) {
  const available = assets.filter((item) => !item.archived || item.id === value?.id);
  return <fieldset className="admin-group">
    <legend>{label}</legend>
    <SelectField label={`Choose ${label.toLowerCase()}`} value={value?.id ?? ""}
      options={[["", "None"], ...available.map((item) => [item.id, item.title] as const)]}
      onChange={(id) => {
        const asset = available.find((item) => item.id === id);
        onChange(asset ? { id, alt: asset.alt, x: .5, y: .5 } : null);
      }} />
    {value && <div className="media-selected">
      <img src={mediaPath(value.id, 320)} alt="" />
      <div className="admin-stack">
        <Field label="Alternative text" value={value.alt} onChange={(alt) => onChange({ ...value, alt })} max={240} />
        {focal && <div className="field-columns">{(["x", "y"] as const).map((axis) => <label key={axis} className="admin-field">
          {axis === "x" ? "Horizontal focal point" : "Vertical focal point"}
          <input type="range" min="0" max="1" step=".05" value={value[axis]} onChange={(e) => onChange({ ...value, [axis]: Number(e.target.value) })} />
        </label>)}</div>}
      </div>
    </div>}
  </fieldset>;
}

export function Drawer({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const modal = ref.current;
    if (modal && !modal.open) modal.showModal();
    return () => modal?.close();
  }, []);
  return <dialog ref={ref} className="admin-drawer" aria-labelledby={titleId} onCancel={(e) => { e.preventDefault(); onClose(); }}>
    <header><h2 id={titleId}>{title}</h2><Button variant="ghost" onClick={onClose}>Close</Button></header>
    <div className="drawer-fields">{children}</div>
  </dialog>;
}

type Item = { id: string; status: RecordStatus };
export function Collection<T extends Item>({ label, records, onChange, create, title, fields, maximum }: {
  label: string; records: T[]; onChange: (records: T[]) => void; create: () => T; title: (record: T) => string;
  fields: (record: T, patch: (record: T) => void) => ReactNode; maximum: number;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("order");
  const [editing, setEditing] = useState<T | null>(null);
  const [confirm, setConfirm] = useState<T | null>(null);
  const shown = records.filter((item) => (filter === "all" || filter === item.status) && title(item).toLowerCase().includes(query.toLowerCase()));
  if (sort === "title") shown.sort((a, b) => title(a).localeCompare(title(b)));
  function move(item: T, offset: number) {
    const list = [...records];
    const position = list.findIndex(({ id }) => id === item.id);
    const target = position + offset;
    if (target < 0 || target >= list.length) return;
    [list[position], list[target]] = [list[target], list[position]];
    onChange(list);
  }
  return <div className="admin-collection">
    <div className="collection-heading"><h3>{label}</h3>
      <Button disabled={records.length >= maximum} onClick={() => setEditing(create())}>Add record</Button></div>
    <div className="collection-filters">
      <Field label="Search records" type="search" value={query} onChange={setQuery} />
      <SelectField label="Status" value={filter} onChange={setFilter}
        options={[["all", "All"], ["included", "Included"], ["draft", "Draft"], ["archived", "Archived"]]} />
      <SelectField label="Sort" value={sort} onChange={setSort} options={[["order", "Display order"], ["title", "Title"]]} />
    </div>
    <div className="admin-table-wrap"><DataTable caption={label} hideCaption>
      <thead><tr><th scope="col">Record</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
      <tbody>{shown.length ? shown.map((item) => {
        const sourceIndex = records.findIndex(({ id }) => id === item.id);
        return <tr key={item.id}><th scope="row">{title(item) || "Untitled record"}</th><td>{item.status}</td><td>
          <div className="admin-actions">
            <Button variant="ghost" onClick={() => setEditing(item)}>Edit</Button>
            <Button variant="ghost" aria-label={`Move ${title(item) || "record"} up`} disabled={sourceIndex === 0} onClick={() => move(item, -1)}>↑</Button>
            <Button variant="ghost" aria-label={`Move ${title(item) || "record"} down`} disabled={sourceIndex === records.length - 1} onClick={() => move(item, 1)}>↓</Button>
            {item.status !== "archived"
              ? <Button variant="ghost" onClick={() => setConfirm(item)}>Archive</Button>
              : <Button variant="ghost" onClick={() => setConfirm(item)}>Delete</Button>}
          </div>
        </td></tr>;
      }) : <tr><td colSpan={3}>No matching records.</td></tr>}</tbody>
    </DataTable></div>
    {editing && <Drawer title={records.some(({ id }) => id === editing.id) ? "Edit record" : "Add record"} onClose={() => setEditing(null)}>
      <div className="admin-stack">
        {fields(editing, setEditing)}
        <SelectField label="Publication status" value={editing.status} options={[["included", "Included"], ["draft", "Draft"], ["archived", "Archived"]]}
          onChange={(status) => setEditing({ ...editing, status: status as RecordStatus })} />
        <Button onClick={() => {
          onChange(records.some(({ id }) => id === editing.id) ? records.map((item) => item.id === editing.id ? editing : item) : [...records, editing]);
          setEditing(null);
        }}>Apply to draft</Button>
      </div>
    </Drawer>}
    {confirm && <Drawer title={confirm.status === "archived" ? "Delete record" : "Archive record"} onClose={() => setConfirm(null)}>
      <p>{title(confirm)}</p>
      <Button onClick={() => {
        onChange(confirm.status === "archived" ? records.filter((item) => item.id !== confirm.id)
          : records.map((item) => item.id === confirm.id ? { ...item, status: "archived" } : item));
        setConfirm(null);
      }}>Confirm</Button>
    </Drawer>}
  </div>;
}
