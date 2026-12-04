# Workbranch

Workbranch is an Angular demo for mapping project work as a top-down tree. Start with the sample website launch board or add your own branches.

## Run locally

With Node.js 24 and npm:

```sh
cd apps/project-tree
npm ci
npm start
```

Open [localhost:4300](http://localhost:4300).

- Choose **New node**, then click open canvas space to place a root node. Use **Place in center** or press Enter while the canvas is focused to place it with the keyboard.
- Use the **+** below an existing node to add a child. Select any node to open the slide-out editor. The editor manages type, title, description, status, priority, parent, and deletion.
- Open **Work items** to see the same board in a table, including priorities and parent items. Select a title to open the editor.
- Drag the canvas to pan or drag a node to reposition it. Scroll or use the zoom controls, then use **Fit all nodes** to see the whole tree.
- Removing a parent promotes its direct children to the deleted node's parent. Root children become root nodes.

## Configure the Work items view

- Use **Filter** to add conditions on standard or custom fields. Use **Add group** to combine nested conditions with All (And) or Any (Or). Filters apply as you edit them. Complete a condition to include it in the results.
- Use **Sort** to add fields in order of precedence and set a direction for each field. Use **Group** to split the results by a choice or date field.
- Use **Color** to mark rows by type, status, or priority, and **Columns** to choose the visible fields. Select a work item type to show its custom columns.
- View settings are saved in the current browser and restored when you return to the page.

## Configure work item types

- Open **Types** to customize Milestone, Epic, Task, and Bug or create a type from scratch. Set its name, description, color, and icon.
- Add text, long text, number, date, Yes / No, and picklist fields. Set help text, required values, and defaults. Reorder fields to control the editor and table column order.
- Select a type in **Work items** to see its custom field columns. Select an item on the canvas or table to edit its values. Defaults apply when creating an item or assigning it to a new type. Newly required fields are validated the next time an item of that type is saved.
- Hide a field to preserve existing values and remove it from the editor and table. Archive a type to keep existing items editable while preventing new assignments. Restore hidden fields and archived types in **Types**.

The board, type definitions, and custom values are saved together in the current browser. Existing boards automatically receive the four starter definitions and retain their work items and positions. The demo requires no accounts, secrets, or backend.

## Structured logging

Workbranch uses the Accelerate Angular logging provider to record work item and type changes and browser storage availability. Events go to the browser console and, for authorized operators, to the administration log. Event messages exclude item titles, descriptions, and field values.

## SDK usage

This standalone demo installs published packages. `@accelerate/ui` supplies the theme, board store, and form controller. `@accelerate/angular` exposes those controllers as Angular signals through its state and forms adapters.

Run `npm test` for graph and persistence regression checks, `npm run typecheck` for TypeScript, and `npm run build` for production output.

## Administration

Open **Administration** or visit `/administration`. The console uses the shared Accelerate UI implementation for role management, permission inspection, audit history, and log search. The canvas and work items still use the current browser's local workspace.

Use a dedicated PostgreSQL database for each environment. Keep its connection string in `WORKBRANCH_DATABASE_URL` on the server. Apply the migrations and create the initial workspace owner using the database's provisioning credentials.

```sh
npm run admin:account -- migrate
npm run admin:account -- owner owner 'Workspace owner'
npm run start:api
```

In another terminal run `npm start`. Enter the access key printed by the owner command. Keys expire after eight hours, are held in browser memory for the current page session, and are stored as hashes in the database. Run `npm run admin:account -- user reviewer 'Read-only reviewer'` to issue another operator a key. Grant that account the required role from the console. Reissuing a key invalidates earlier keys for the account. Use `npm run admin:account -- revoke reviewer` to invalidate its keys immediately.

For Vercel, use `apps/project-tree` as the project root and enable source files outside the root directory. The console imports the shared UI directly from this checkout while its SDK version awaits publication. Place the runtime database connection string in the appropriate Vercel environment. The runtime database role needs only SELECT on the Workbranch account and key tables, read and write access for the authorization tables, SELECT and INSERT on audit events and logs, and USAGE on their identity sequences.

Signed-in operators with `logging.write` send allowlisted board events. The log viewer shows up to 100 matching events from the last 30 days and accepts a request or trace ID. Board contents and credentials are excluded. Sessions without a configured database receive an unavailable status from the API.
