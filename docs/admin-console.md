# Administration console

Mount `<acc-admin-console>` on an Angular or React administration route to reuse the access management, audit history, and log search screens. Import `@accelerate/ui/theme.css` and `@accelerate/ui/admin-console.css` at the app root and apply `acc-theme` to a parent of the console. Register the element in the browser with `registerAdminConsole()` from `@accelerate/ui/admin-console`. The module can be imported by a server-rendered app.

The console uses a vertical sidebar for its available views. On narrow screens, the sidebar stacks above the active view. Its tables use the standard Accelerate table classes, with labeled rows on narrow screens. Each table has independent controls for filtering, grouping, multiple sort fields, row colors, and column visibility. Filters and table controls wrap on narrow screens.

Each app supplies an `AdminConsoleClient` backed by its authenticated API. Include only the sections available to the current session. Omit `access.apply` for a read-only access overview. Pass each request's abort signal to the underlying HTTP client. Set the element's `client` property to the new client when the account or tenant changes, or to `null` when the user signs out.

| Section | App backend responsibilities |
| --- | --- |
| Access management | Return the app's permission catalog, roles, and assignments. Use the app's authorization engine for permission inspection. Verify the actor and authorize each read or change for the current tenant. Record role and assignment changes with the identity audit API. |
| Audit history | Return a bounded list of audit events after checking the actor and tenant scope. |
| Logs | Query the app's logging destination after checking the actor and tenant scope. Filter by level, start time, and request or trace ID. Return a bounded list of display fields. |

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
} from "@accelerate/ui/admin-console";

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

The public Workbranch demo uses sample access and audit data and keeps logs from the current browser session in memory. See [Workbranch Administration](../apps/project-tree/README.md#administration).
