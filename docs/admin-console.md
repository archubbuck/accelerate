# Administration console

Mount `<acc-admin-console>` on an Angular or React administration route to reuse the access management, audit history, and log search screens. Import `@acceleratorsdk/ui/theme.css` and `@acceleratorsdk/ui/admin-console.css` at the app root and apply `acc-theme` to a parent of the console. Register the element in the browser with `registerAdminConsole()` from `@acceleratorsdk/ui/admin-console`. The module can be imported by a server-rendered app.

The console uses a vertical sidebar for its available views. On narrow screens, the sidebar stacks above the active view. Its tables use the standard Accelerate table classes, with labeled rows on narrow screens. Each table has independent controls for filtering, grouping, multiple sort fields, row colors, and column visibility. Filters and table controls wrap on narrow screens.

Each app supplies an `AdminConsoleClient` backed by its authenticated API. Include only the sections available to the current session. Omit `access.apply` for a read-only access overview. Pass each request's abort signal to the underlying HTTP client. Set the element's `client` property to the new client when the account or tenant changes, or to `null` when the user signs out.

| Section | App backend responsibilities |
| --- | --- |
| Access management | Return the app's permission catalog, roles, and assignments. Use the app's authorization engine for permission inspection. Verify the actor and authorize each read or change for the current tenant. Record role and assignment changes with the identity audit API. |
| Audit history | Return a bounded list of audit events after checking the actor and tenant scope. |
| Logs | Query the app's logging destination after checking the actor and tenant scope. Filter by level, start time, and request or trace ID. Return a bounded list of display fields. |

Hosts with their own access navigation can set the `access-view` attribute to `roles`, `permissions`, or `users` to render just that part of access management. Omit the attribute for the combined access view. Call the element’s `refresh()` method after saving from a host-owned form to reload the active view with its current query. Hosts can also set `hide-access-heading`, `hide-permission-inspector`, or `hide-audit-refresh` to omit those controls. Set `log-search="correlation"` to keep only request and trace ID search, or `log-search="none"` to omit the search form.

Angular consumers can set `CUSTOM_ELEMENTS_SCHEMA` on the route component and bind the client as a property.

```html
<acc-admin-console [client]="adminClient()"></acc-admin-console>
```

Call registration before bootstrapping the browser app. React consumers can use a ref to set the property in an effect. A host element keeps the same setup compatible with React 18 and newer.

```tsx
import { useEffect, useRef } from "react";
import {
  registerAdminConsole,
  type AdminConsoleClient,
  type AdminConsoleElement,
} from "@acceleratorsdk/ui/admin-console";

function AdminRoute({ client }: { client: AdminConsoleClient | null }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    registerAdminConsole();
    const container = host.current;
    if (!container) return;
    const console = document.createElement("acc-admin-console") as AdminConsoleElement;
    console.client = client;
    container.append(console);
    return () => console.remove();
  }, [client]);
  return <div ref={host} />;
}
```

Workbranch uses sample access and audit data and lets users add records for the current browser tab session. See [Workbranch Administration](../apps/workbranch/README.md#administration).

## Standard data table

Use `createDataTable` from `@acceleratorsdk/ui/data-table` for a table with Filter, Group, Sort, Color, and Columns in any browser app. Load `@acceleratorsdk/ui/theme.css` and `@acceleratorsdk/ui/data-table.css` and mount the table under an `acc-theme` ancestor. The Administration stylesheet already includes the table stylesheet.

```ts
import { createDataTable } from "@acceleratorsdk/ui/data-table";

const renderTable = createDataTable({ hideCaption: true });
host.replaceChildren(renderTable("Team members", ["Name", "Role"], [
  ["Sam", "Reviewer"],
  ["Lee", "Owner"],
]));
```

In React or Angular, create the renderer once per component instance and mount its output into a host element after the view is ready. Call the same renderer with the same caption and columns when rows change to retain the view settings. Cells accept text or an owned DOM element. The toolbar filters and sorts the rows you supply. For a paged or remote data source, apply server-side query criteria before supplying the resulting rows.
