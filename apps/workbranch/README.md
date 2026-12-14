# Workbranch

Workbranch is an Angular demo for mapping project work as a top-down tree. Start with the sample website launch board or add your own branches.

## Run locally

With Node.js 24 and npm:

```sh
cd apps/workbranch
npm ci
npm start
```

Open [localhost:4300](http://localhost:4300).

- Choose **+** in the upper-right corner of the canvas, then select open space to place a root node. Use **Place in center** or press Enter while the canvas is focused to place it with the keyboard.
- Use the **+** below an existing node to add a child. Select any node to open the slide-out editor. The editor manages type, title, description, status, priority, parent, and deletion.
- Open **Work Items** to see the same board in a table, including priorities and parent items. Choose **+** to create an item or select a title to edit it.
- To change a link, open the node editor, choose a **Parent node**, and save. Choose **No parent** to detach the item.
- Drag the canvas to pan or drag a node to reposition it. Scroll or use the zoom controls, then use **Fit all nodes** to see the whole tree.
- Removing a parent promotes its direct children to the deleted node's parent. Root children become root nodes.

## Configure the Work Items view

- Use **Filter** to add conditions on standard or custom fields. Use **Add group** to combine nested conditions with All (And) or Any (Or). Filters apply as you edit them. Complete a condition to include it in the results.
- Use **Sort** to add fields in order of precedence and set a direction for each field. Use **Group** to split the results by a choice or date field.
- Use **Color** to mark rows by type, status, or priority, and **Columns** to choose the visible fields. Select a work item type to show its custom columns.
- View settings are saved in the current browser and restored when you return to the page.

## Annotate Workbranch

Choose **Annotate page** in the Workbranch header. Comment on the
current page, select a canvas card or work-item title, draw a region, or select
a group of elements. Comments stay available as you navigate between views.
Use **Copy AI prompt** to copy the comments with their routes and targets, then
paste the prompt into a coding assistant. Reloading the app clears the comments.

## Configure work item types

- Open **Administration → Work Item Types** to customize Milestone, Epic, Task, and Bug or create a type from scratch. Set its name, description, color, and icon.
- Add text, long text, number, date, Yes / No, and picklist fields. Set help text, required values, and defaults. Reorder fields to control the editor and table column order.
- Select a type in **Work Items** to see its custom field columns. Select an item on the canvas or table to edit its values. Defaults apply when creating an item or assigning it to a new type. Newly required fields are validated the next time an item of that type is saved.
- Hide a field to preserve existing values and remove it from the editor and table. Archive a type to keep existing items editable while preventing new assignments. Restore hidden fields and archived types in **Work item types**.

The board, type definitions, and custom values are saved together in the current browser. Existing boards automatically receive the four starter definitions and retain their work items and positions. The demo requires no accounts, secrets, or backend.

## Structured logging

Workbranch uses the Accelerate Angular logging provider to record work item and type changes and browser storage availability. Events go to the local administration log and browser console. Event messages exclude item titles, descriptions, and field values.

## SDK usage

This standalone demo installs published packages. `@accelerate/ui` supplies the theme, board store, and form controller. `@accelerate/angular` exposes those controllers as Angular signals through its state and forms adapters.

Run `npm test` for graph and persistence regression checks, `npm run typecheck` for TypeScript, and `npm run build` for production output.

## Administration

Open **Administration** or visit `/administration` to explore the browser-local demo. **Roles** lists example roles and their status. **Permissions** shows the permission matrix. **Users** lists their role assignments. **Activity** shows audit records and logs in one table, newest first. The **Type** column distinguishes audit events from logs, including Workbranch activity recorded during the current browser session. Roles, Permissions, Users, and Work Item Types have **+** buttons that open slide-out panels. Manually added access records are stored for the current browser tab session and survive a reload. Work item types are stored with the board.

Work Items still uses the current browser's local workspace. The public console runs in the browser without a sign-in or a database connection.

## Connect Azure Boards in Preview

Workbranch supports one personal Azure DevOps Services connection per signed-in user. In **Settings → Integrations**, sign in and enter the organization name, project name, and one organization-scoped PAT. **Test and connect** validates project access before encrypting and saving the token. **Work Items (Read & write)** covers viewing and editing. Azure Boards checks the saved token and your project permissions when you save an edit. The canvas and table share a project view capped at 250 recently changed items. Open an item and select **Edit fields** to change supported fields. Azure Boards enforces project permissions and process rules, and Workbranch checks the work item revision when saving. Assigned To suggests Azure Boards users as you type. Workbranch uses the work item type’s allowed assignees when available. Organization identity search uses the same PAT with **Identity (Read)**. Rich text fields use plain-text editing. Use **Refresh** to pull changes made in Azure Boards and select **Local demo** to return to the browser-local board. Disconnect removes the saved credential. To revoke the token itself, use Azure DevOps.

The same-origin integration API needs these environment variables. Set them for the intended Preview branch and use a separate database and encryption key for any later production rollout.

| Variable | Purpose |
| --- | --- |
| `WORKBRANCH_CLERK_PUBLISHABLE_KEY` | Publishable key from the dedicated Workbranch Clerk instance. |
| `WORKBRANCH_DATABASE_URL` | Server-side Neon Postgres connection string. Apply `server/azure-credentials.sql` to this database before enabling the integration. |
| `WORKBRANCH_PAT_KEY` | Base64-encoded 32-byte AES key held in the server environment, separate from Postgres. |
| `WORKBRANCH_ALLOWED_ORIGINS` | Comma-separated exact HTTPS origins for any custom aliases. Vercel Preview deployment and branch URLs are included automatically. For local API development specify the local origin explicitly. |

The public demo runs without these settings. For an acceptance check, use a sandbox project and verify that a known item ID and state appear in both views, that a change made in Azure appears after refresh, and that a second account cannot use the first account’s connection. Use a PAT within the application’s password field.
