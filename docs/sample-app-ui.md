# Sample app UI

Load the shared stylesheet once in the app entry point. In Next.js App Router, import it from the root layout. In Angular, include it in the global stylesheet.

```tsx
import "@accelerate/ui/theme.css";
import {
  AppShell, Button, FormField, InlineNotice, PageHeader, SectionCard,
} from "@accelerate/react/components";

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
