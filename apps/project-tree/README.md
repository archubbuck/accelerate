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

The demo includes four work item types: milestone, epic, task, and bug. The board is saved in the current browser. It starts with sample data and requires no accounts, secrets, or backend.

## SDK usage

This standalone demo installs published packages. `@accelerate/ui` supplies the theme, board store, and form controller. `@accelerate/angular` exposes those controllers as Angular signals through its state and forms adapters.

Run `npm test` for graph and persistence regression checks, `npm run typecheck` for TypeScript, and `npm run build` for production output.
