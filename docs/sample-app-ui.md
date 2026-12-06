# Sample app UI

Load the shared stylesheet once in the app entry point. In Next.js App Router, import it from the root layout. In Angular, include it in the global stylesheet.

```tsx
import "@acceleratorsdk/ui/theme.css";
import {
  AppShell, Button, FormField, InlineNotice, PageHeader, SectionCard,
} from "@acceleratorsdk/react/components";

export function SampleApp() {
  return (
    <div className="acc-theme">
      <AppShell
        brand={<a href="/">AccessLab</a>}
        links={[
          { href: "/documents", label: "Documents", current: "page" },
          { href: "/permissions", label: "Permissions" },
        ]}
        account={<a href="/account">My account</a>}
      >
        <PageHeader title="Documents" description="Review access to shared documents." />
        <SectionCard aria-label="Document search">
          <form action="/documents" method="get" role="search">
            <FormField id="document-query" name="q" label="Document name" type="search" />
            <Button type="submit">Search</Button>
          </form>
        </SectionCard>
        <InlineNotice>Showing documents available to your account.</InlineNotice>
      </AppShell>
    </div>
  );
}
```

The default theme uses the light Trading Lab practice palette. Set `data-theme="dark"` on the same element to use the research palette. Override variables such as `--acc-primary`, `--acc-on-primary`, and `--acc-content-width` on your theme wrapper to customize the accent and layout. The CSS uses explicit `acc-*` classes so other global page styles can coexist.

`AppShell` renders the main landmark and provides a keyboard-accessible skip link. Supply the current navigation item from your router, using `current: "page"` for an exact match and `current: "location"` for a parent item. Its navigation uses standard links by default. In a Next.js client component, pass `linkComponent={Link}` from `next/link` to preserve client-side navigation. Brand and account slots accept app-owned links or controls.

Use a unique `id` for each `FormField`. Its description and error are associated with the input. `Button` defaults to `type="button"`. Set `type="submit"` for a form submission. `InlineNotice` uses a polite status for informational updates and an alert for errors by default. For dynamic updates, mount the notice before changing its contents so assistive technology can announce the change.

## Tables and summaries

Use the native table elements inside `DataTable` to keep captions, row headers, and column headers meaningful. The table scrolls within its own keyboard-focusable region. Set `data-align="end"` on numeric headers and cells for consistent alignment and tabular numbers. Use `hideCaption` when a nearby heading already names the table so the caption remains available to assistive technology.

```tsx
import { DataTable, DetailList, MetricCard, SectionCard } from "@acceleratorsdk/react/components";

export function PriceSummary() {
  return (
    <SectionCard aria-label="Price summary">
      <MetricCard label="Latest close" value="$101.25" description="December 1" />
      <DetailList items={[{ id: "sessions", label: "Trading sessions", value: 2 }]} />
      <DataTable caption="Daily closing prices">
        <thead>
          <tr><th scope="col">Date</th><th scope="col" data-align="end">Close</th></tr>
        </thead>
        <tbody>
          <tr><th scope="row">December 1</th><td data-align="end">$101.25</td></tr>
          <tr><th scope="row">November 30</th><td data-align="end">$100.00</td></tr>
        </tbody>
      </DataTable>
    </SectionCard>
  );
}
```

Pass `state={{ kind: "empty", message: "No matching records." }}` in place of table children to present an empty state. Use `kind: "loading"` for pending data or `kind: "error"` for a failed request. Row formatting, sorting, and paging stay with the consumer. For an interactive data source, pair the renderer with `createTable` from `@acceleratorsdk/ui/tables` and `useTableSnapshot` from `@acceleratorsdk/react/tables`.

## Angular components

Import the theme in your global stylesheet with `@import "@acceleratorsdk/ui/theme.css";`
and add `acc-theme` to the application root. Import the standalone components into
the component that uses them. For the reactive form in this example, also import
`ReactiveFormsModule` and define `query` as a `FormControl`.

```ts
import {
  AccButton, AccFieldControl, AccFormField, AccMetricCard,
} from "@acceleratorsdk/angular/components";
```

```html
<dl accMetricCard label="Work items" [value]="42" description="Open items"></dl>
<form>
  <acc-form-field controlId="query" label="Search" description="Enter a name">
    <input accFieldControl [formControl]="query" required>
  </acc-form-field>
  <button accButton variant="secondary">Cancel</button>
  <button accButton type="submit">Search</button>
</form>
```

Use `AccFieldControl` on a projected native input, select, or textarea. Native
validation and Angular Forms directives attach directly to that control. Set
`controlId` on the field to connect the label, description, and error, and pass
`describedBy` to reference any additional help text. In an existing app, these
imports can be introduced one component or page at a time.
