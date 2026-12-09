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

- Choose **New work item**, then click open canvas space to place a root node. Use **Place in center** or press Enter while the canvas is focused to place it with the keyboard.
- Use the **+** below an existing node to add a child. Select any node to open the slide-out editor. The editor manages type, title, description, status, priority, parent, and deletion.
- Open **Work items** to see the same board in a table. Use **New work item** to create a root or select its parent in the form. The canvas places table-created items automatically.
- Select an item title to open the editor. Use **Show on canvas** to find the item in the tree, or **Open in work items** to go back to the table editor. **Copy item link** links directly to the editor in any browser with that item.
- Drag the canvas to pan or drag a node to reposition it. Scroll or use the zoom controls, then use **Fit all nodes** to see the whole tree.
- Removing a parent promotes its direct children to the deleted node's parent. Root children become root nodes.

## Configure the Work items view

- Use **Filter** to add conditions on standard or custom fields. Use **Add group** to combine nested conditions with All (And) or Any (Or). Filters apply as you edit them. Complete a condition to include it in the results.
- Use **Sort** to add fields in order of precedence and set a direction for each field. Use **Group** to split the results by a choice or date field.
- Use **Color** to mark rows by type, status, or priority, and **Columns** to choose the visible fields. Select a work item type to show its custom columns.
- View settings are saved in the current browser and restored when you return to the page.

## Annotate Workbranch

Choose **Annotate page** at the bottom of any Workbranch view. Comment on the
current page, select a canvas card or work-item title, draw a region, or select
a group of elements. Comments stay available as you navigate between views.
During selection, the toolbar shrinks and moves to a corner. Use **Move bar**
if the controls cover a target.
Use **Copy AI prompt** to copy the comments with their routes and targets, then
paste the prompt into a coding assistant. Reloading the app clears the comments.

## Configure work item types

- Open **Types** to customize Milestone, Epic, Task, and Bug or create a type from scratch. The canvas card preview updates as you change the type's name, color, and icon.
- Each visible custom field has an item editor preview that shows its input, label, default, and help text.
- Add text, long text, number, date, Yes / No, and picklist fields. Set help text, required values, and defaults. Reorder fields to control the editor and table column order.
- Select a type in **Work items** to see its custom field columns. Select an item on the canvas or table to edit its values. Defaults apply when creating an item or assigning it to a new type. Newly required fields are validated the next time an item of that type is saved.
- Hide a field to preserve existing values and remove it from the editor and table. Archive a type to keep existing items editable while preventing new assignments. Restore hidden fields and archived types in **Types**.

Open **Local workspace** in the header for a summary of what is saved. The board, type definitions, and custom values are saved together in the current browser. Existing boards automatically receive the four starter definitions and retain their work items and positions. The demo requires no accounts, secrets, or backend.

## Structured logging

Workbranch uses the Accelerate Angular logging provider to record work item and type changes and browser storage availability. Events go to the local administration log and browser console. Event messages exclude item titles, descriptions, and field values.

## SDK usage

This standalone demo installs published packages. `@accelerate/ui` supplies the theme, board store, and form controller. `@accelerate/angular` exposes those controllers as Angular signals through its state and forms adapters.

Run `npm test` for graph and persistence regression checks, `npm run typecheck` for TypeScript, and `npm run build` for production output.

## Administration

Open **Administration** or visit `/administration` to explore the read-only demo. Access Management shows example roles, assignments, and a working permission inspector. Audit History shows sample events. Logs includes sample entries and Workbranch activity recorded during the current browser session. Search by level, time, or request ID.

Work Items still uses the current browser's local workspace. The public console runs in the browser without a sign-in or a database connection.
