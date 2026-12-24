# Adopt the shared Data Table

Use the inventory to find variants, then move each view to a shared React or Angular wrapper. The My Work and Team Queue fixtures under [tools/verification/table-adoption](../tools/verification/table-adoption) demonstrate the migration.

## Inventory existing UI

```sh
npx --package @acceleratorsdk/tooling accelerate-ui-inventory --root ./app
npx --package @acceleratorsdk/tooling accelerate-ui-inventory --root ./app --scope src/work-items --json
```

The command only reads local source. It reports file, line, and column, table type, evidence, and suggested replacements. JSON schema version 1 includes coverage diagnostics and suggested consolidation groups. Suggestions use visible column counts and detected controls. Review the semantics and existing server calls before choosing a replacement. The scanner handles native JSX tables, selected table-library imports, Angular inline and linked HTML, and direct shared wrapper patterns. Dynamic templates and custom wrappers may need manual review. In a monorepo, select the app's own root or a project-relative source scope.

## Connect the managed toolbar to a server

Use `ServerDataTable` from `@acceleratorsdk/react/components` or `AccServerDataTable` from `@acceleratorsdk/angular/components`. Pass the same options to either wrapper. Import `@acceleratorsdk/ui/theme.css` and `@acceleratorsdk/ui/data-table.css` and apply `acc-theme` to the containing region.

```ts
import type { ServerDataTableOptions } from "@acceleratorsdk/ui/data-table";

const options: ServerDataTableOptions<WorkItem> = {
  caption: "My Work",
  columns: [{ id: "title", label: "Work item" }, { id: "status", label: "Status" }],
  provider: { load: loadMyWork },
  cells: item => [item.title, item.status],
};
```

Use `<ServerDataTable options={options} />` in React and `<acc-server-data-table [options]="options" />` in an Angular template after importing the standalone component. Keep the options reference stable while the view is active (for example, memoize it in React). Changing that reference starts a new view and query. Give Team Queue an options object with its own caption and provider.

The provider receives a zero-based page, page size, optional single-column sort, text filter, and an abort signal. Apply authorization, filtering, and sorting to the complete data set before taking the requested page. Return that slice and the total count of authorized matching rows. Map the SDK's column IDs to the server's permitted fields. Set `sortable: false` on an ineligible column and `filterable: false` if the provider lacks text search. Column visibility and row coloring are presentation features. Keep route permissions and row links in the app. Existing rows-only managed tables keep their client-side controls.

## Verify the migration

After building the canonical packages, install Chromium for the workspace Playwright version and run the packed-consumer verification.

```sh
pnpm --filter @accelerate/design-mcp exec playwright-core install chromium
node tools/verification/table-adoption/run.mjs
```

The verification scans both legacy and migrated fixtures. It opens My Work and Team Queue in React and Angular, checks paging, full-result sorting and filtering, authorization, retry, row links, keyboard sorting, and narrow-screen layout.
