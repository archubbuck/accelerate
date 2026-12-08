import { createTable, type TableDataProvider, type TableQuery } from "@acceleratorsdk/ui/tables";

export type DataTableCell = string | HTMLElement;
type Row = readonly DataTableCell[];
type Panel = "Filter" | "Group" | "Sort" | "Color" | "Columns";
type Rule = { column: number; value: string };
type Sort = { column: number; direction: "asc" | "desc" };

interface TableViewState {
  columns: string;
  filters: Rule[];
  matchAny: boolean;
  sorts: Sort[];
  group: number;
  color: number;
  hidden: Set<number>;
}

export interface ServerDataTableOptions<RowData> {
  readonly caption: string;
  readonly columns: readonly { readonly id: string; readonly label: string; readonly sortable?: boolean }[];
  readonly provider: TableDataProvider<RowData>;
  readonly cells: (row: RowData) => Row;
  readonly initialQuery?: TableQuery;
  readonly pageSizes?: readonly number[];
  readonly filterable?: boolean;
  readonly filterDebounceMs?: number;
  readonly hideCaption?: boolean;
}

interface ServerView {
  readonly ids: readonly string[];
  readonly sortable: ReadonlySet<string>;
  readonly filterable: boolean;
  readonly pageSizes: readonly number[];
  read(): { query: TableQuery; rows: readonly Row[]; total?: number; loading: boolean; failed: boolean };
  load(query: TableQuery): void;
  onRender(render: () => void): void;
}

export type DataTableView = (caption: string, columns: string[], rows: readonly Row[]) => HTMLElement;

const panels: readonly Panel[] = ["Filter", "Group", "Sort", "Color", "Columns"];
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const valueOf = (cell: DataTableCell | undefined) => typeof cell === "string" ? cell : cell?.textContent ?? "";

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(label: string, action: () => void): HTMLButtonElement {
  const node = element("button", label, "acc-data-table-action");
  node.type = "button";
  node.addEventListener("click", action);
  return node;
}

/** Creates a table renderer with independent settings for each caption. Call the renderer in the browser. */
export function createDataTable({ hideCaption = false }: { hideCaption?: boolean } = {}): DataTableView {
  return createDataTableView(hideCaption);
}

function createDataTableView(hideCaption: boolean, server?: ServerView) {
  const views = new Map<string, TableViewState>();
  return (caption: string, columns: string[], rows: readonly Row[]) => {
    const signature = JSON.stringify(columns);
    const saved = views.get(caption);
    const state: TableViewState = saved?.columns === signature ? saved : {
      columns: signature, filters: [], matchAny: false, sorts: [], group: -1, color: -1, hidden: new Set(),
    };
    views.set(caption, state);
    const frame = element("div", "", "acc-data-table");
    const toolbar = element("div", "", "acc-data-table-toolbar");
    toolbar.setAttribute("role", "group");
    toolbar.setAttribute("aria-label", caption + " view settings");
    const settings = element("div", "", "acc-data-table-settings");
    const region = element("div", "", "acc-table-container");
    region.setAttribute("role", "region");
    region.setAttribute("aria-label", caption);
    region.tabIndex = 0;
    const count = element("span", "", "acc-data-table-count");
    count.setAttribute("role", "status");
    let open: Panel | undefined;
    const availablePanels = server
      ? panels.filter(panel => panel !== "Group" && (panel !== "Filter" || server.filterable)
          && (panel !== "Sort" || server.sortable.size > 0))
      : panels;
    const triggers = availablePanels.map(panel => button(panel, () => {
      open = open === panel ? undefined : panel;
      renderSettings();
    }));
    toolbar.append(...triggers, count);
    frame.append(toolbar, settings, region);
    const pagination = element("div", "", "acc-data-table-toolbar");
    pagination.setAttribute("role", "group");
    pagination.setAttribute("aria-label", caption + " pagination");
    if (server) frame.append(pagination);

    function select(label: string, options: ReadonlyArray<readonly [number | string, string]>, value: number | string, change: (value: string) => void) {
      const control = element("select", "", "acc-field-input");
      control.setAttribute("aria-label", label);
      for (const [id, name] of options) control.append(new Option(name, String(id)));
      control.value = String(value);
      control.addEventListener("change", () => change(control.value));
      return control;
    }

    const columnOptions = columns.map((label, index) => [index, label] as const);
    const byColumn = (label: string, value: number, change: (index: number) => void, none = false) =>
      select(label, none ? [[-1, "None"], ...columnOptions] : columnOptions, value, v => change(Number(v)));

    function setControls(focus?: () => HTMLElement | null | undefined) {
      renderSettings();
      renderRows();
      focus?.()?.focus();
    }

    function renderSettings() {
      for (const [index, trigger] of triggers.entries()) trigger.setAttribute("aria-expanded", String(availablePanels[index] === open));
      settings.replaceChildren();
      settings.hidden = !open;
      if (server && open === "Filter") {
        const input = element("input", "", "acc-field-input");
        input.type = "search";
        input.setAttribute("aria-label", "Filter rows");
        input.placeholder = "Search rows";
        input.value = server.read().query.filter ?? "";
        input.addEventListener("input", () => {
          const query = server.read().query;
          server.load({ ...query, page: 0, filter: input.value.trim() || undefined });
        });
        settings.append(input);
        return;
      }
      if (server && open === "Sort") {
        const options = [...server.sortable].map(id => [id, columns[server.ids.indexOf(id)]] as const);
        const sort = server.read().query.sort;
        const field = select("Sort field", [["", "None"], ...options], sort?.column ?? "", column => {
          server.load({ ...server.read().query, page: 0, sort: column ? { column, direction: sort?.direction ?? "asc" } : undefined });
          renderSettings();
          settings.querySelector("select")?.focus();
        });
        const direction = select("Sort direction", [["asc", "Ascending"], ["desc", "Descending"]], sort?.direction ?? "asc", value => {
          if (field.value) server.load({ ...server.read().query, page: 0, sort: {
            column: field.value, direction: value === "desc" ? "desc" : "asc",
          } });
        });
        direction.disabled = !sort;
        settings.append(field, direction);
        return;
      }
      if (open === "Filter") {
        if (state.filters.length > 1) {
          settings.append(select("Match filters", [["all", "Match all filters"], ["any", "Match any filter"]], state.matchAny ? "any" : "all", value => {
            state.matchAny = value === "any";
            renderRows();
          }));
        }
        for (const [index, rule] of state.filters.entries()) {
          const editor = element("div", "", "acc-data-table-rule");
          const input = element("input", "", "acc-field-input");
          input.setAttribute("aria-label", "Filter value " + (index + 1));
          input.placeholder = "Contains…";
          input.value = rule.value;
          input.addEventListener("input", () => { rule.value = input.value; renderRows(); });
          editor.append(byColumn("Filter field " + (index + 1), rule.column, column => { rule.column = column; renderRows(); }),
            input, button("Remove filter", () => { state.filters.splice(index, 1); setControls(() => settings.lastElementChild as HTMLElement); }));
          settings.append(editor);
        }
        settings.append(button("+ Add filter", () => {
          state.filters.push({ column: 0, value: "" });
          setControls(() => settings.querySelector<HTMLElement>('[aria-label="Filter value ' + state.filters.length + '"]'));
        }));
      }
      if (open === "Sort") {
        for (const [index, sort] of state.sorts.entries()) {
          const editor = element("div", "", "acc-data-table-rule");
          const options = columnOptions.filter(([id]) => id === sort.column || !state.sorts.some(item => item.column === id));
          const reorder = (offset: -1 | 1) => {
            const label = offset === -1 ? "Move sort up" : "Move sort down";
            const target = index + offset;
            const move = button(label, () => {
              [state.sorts[index], state.sorts[target]] = [state.sorts[target], state.sorts[index]];
              setControls(() => settings.querySelector<HTMLElement>('[aria-label="Sort field ' + (target + 1) + '"]'));
            });
            move.disabled = target < 0 || target >= state.sorts.length;
            return move;
          };
          editor.append(select("Sort field " + (index + 1), options, sort.column, value => {
            sort.column = Number(value);
            setControls(() => settings.querySelector<HTMLElement>('[aria-label="Sort field ' + (index + 1) + '"]'));
          }), select("Sort direction " + (index + 1), [["asc", "Ascending"], ["desc", "Descending"]], sort.direction, value => {
            sort.direction = value === "desc" ? "desc" : "asc";
            renderRows();
          }), reorder(-1), reorder(1), button("Remove sort", () => { state.sorts.splice(index, 1); setControls(() => settings.lastElementChild as HTMLElement); }));
          settings.append(editor);
        }
        const add = button("+ Add sort", () => {
          const next = columnOptions.find(([id]) => !state.sorts.some(sort => sort.column === id));
          if (!next) return;
          state.sorts.push({ column: next[0], direction: "asc" });
          setControls(() => settings.querySelector<HTMLElement>('[aria-label="Sort field ' + state.sorts.length + '"]'));
        });
        add.disabled = state.sorts.length === columns.length;
        settings.append(add);
      }
      if (open === "Group") settings.append(byColumn("Group by", state.group, column => { state.group = column; renderRows(); }, true));
      if (open === "Color") settings.append(byColumn("Color rows by", state.color, column => { state.color = column; renderRows(); }, true));
      if (open === "Columns") {
        for (const [index, column] of columns.entries()) {
          const label = element("label", "", "acc-data-table-column");
          const checkbox = element("input");
          checkbox.type = "checkbox";
          checkbox.checked = !state.hidden.has(index);
          checkbox.disabled = index === 0;
          checkbox.addEventListener("change", () => {
            if (checkbox.checked) state.hidden.delete(index);
            else state.hidden.add(index);
            renderRows();
          });
          label.append(checkbox, column);
          settings.append(label);
        }
      }
    }

    function renderServerRows(view: ServerView) {
      const { query, rows: pageRows, total, loading, failed } = view.read();
      const pageCount = Math.max(1, Math.ceil((total ?? 0) / query.pageSize));
      count.textContent = loading ? "Loading rows…" : failed ? "Could not load rows." : (total ?? 0) + (total === 1 ? " result" : " results");
      region.setAttribute("aria-busy", String(loading));
      region.replaceChildren();
      if (failed) {
        region.append(button("Retry", () => {
          region.focus();
          view.load(query);
        }));
      } else if (!loading && pageRows.length) {
        const sort = query.sort && { column: view.ids.indexOf(query.sort.column), direction: query.sort.direction };
        region.append(renderTable(caption, columns, new Map([["", pageRows]]), state, hideCaption, sort));
      } else if (!loading) {
        region.append(element("p", query.filter ? "No matching rows." : "No results.", "acc-data-table-empty"));
      }
      previous.disabled = loading || failed || query.page === 0;
      next.disabled = loading || failed || query.page + 1 >= pageCount;
      pageStatus.textContent = "Page " + (query.page + 1) + (total === undefined ? "" : " of " + pageCount);
    }

    const move = (offset: number) => {
      if (!server) return;
      const query = server.read().query;
      pagination.focus();
      server.load({ ...query, page: query.page + offset });
    };
    const previous = button("Previous page", () => move(-1));
    const next = button("Next page", () => move(1));
    const pageStatus = element("span");
    if (server) {
      pagination.tabIndex = -1;
      pageStatus.setAttribute("role", "status");
      const sizes = server.pageSizes.map(size => [size, String(size)] as const);
      pagination.append(previous, pageStatus, next,
        select("Rows per page", sizes, server.read().query.pageSize, value => {
          server.load({ ...server.read().query, page: 0, pageSize: Number(value) });
        }));
    }

    function renderRows() {
      if (server) {
        renderServerRows(server);
        return;
      }
      const active = state.filters.filter(rule => rule.value.trim());
      const matches = (row: Row, rule: Rule) =>
        valueOf(row[rule.column]).toLocaleLowerCase().includes(rule.value.trim().toLocaleLowerCase());
      const filtered = rows.filter(row => !active.length || (state.matchAny
        ? active.some(rule => matches(row, rule)) : active.every(rule => matches(row, rule))));
      if (state.sorts.length) filtered.sort((a, b) => {
        for (const { column, direction } of state.sorts) {
          const result = collator.compare(valueOf(a[column]), valueOf(b[column]));
          if (result) return direction === "asc" ? result : -result;
        }
        return 0;
      });
      count.textContent = (filtered.length === rows.length ? filtered.length : filtered.length + " of " + rows.length)
        + (rows.length === 1 ? " row" : " rows");
      region.replaceChildren();
      if (!filtered.length) {
        region.append(element("p", active.length ? "No matching rows." : "No results.", "acc-data-table-empty"));
        return;
      }
      const groups = new Map<string, Row[]>();
      for (const row of filtered) {
        const key = state.group === -1 ? "" : valueOf(row[state.group]);
        const group = groups.get(key) ?? [];
        group.push(row);
        groups.set(key, group);
      }
      region.append(renderTable(caption, columns, groups, state, hideCaption));
    }

    frame.addEventListener("keydown", event => {
      if (event.key !== "Escape" || !open) return;
      const trigger = triggers[availablePanels.indexOf(open)];
      open = undefined;
      renderSettings();
      trigger.focus();
      event.preventDefault();
    });
    renderSettings();
    renderRows();
    server?.onRender(renderRows);
    return frame;
  };
}

function renderTable(
  caption: string, columns: string[], groups: ReadonlyMap<string, readonly Row[]>,
  state: TableViewState, hideCaption: boolean, sort?: Sort,
): HTMLTableElement {
  const visible = columns.map((label, index) => ({ label, index })).filter(column => !state.hidden.has(column.index));
  const table = element("table", "", "acc-table");
  table.setAttribute("role", "table");
  const title = table.createCaption();
  if (hideCaption) title.className = "acc-table-caption-hidden";
  title.textContent = caption;
  const head = table.createTHead();
  head.setAttribute("role", "rowgroup");
  const headings = head.insertRow();
  headings.setAttribute("role", "row");
  for (const { label, index } of visible) {
    const header = element("th", label);
    header.scope = "col";
    if (sort?.column === index) header.setAttribute("aria-sort", sort.direction === "asc" ? "ascending" : "descending");
    header.setAttribute("role", "columnheader");
    headings.append(header);
  }
  for (const [key, rows] of groups) {
    const body = table.createTBody();
    body.setAttribute("role", "rowgroup");
    if (state.group !== -1) {
      const row = body.insertRow();
      row.setAttribute("role", "row");
      const heading = element("th", (key || "Empty") + " · " + rows.length, "acc-data-table-group");
      heading.scope = "rowgroup";
      heading.colSpan = visible.length;
      row.append(heading);
    }
    for (const values of rows) {
      const row = body.insertRow();
      row.setAttribute("role", "row");
      if (state.color !== -1) {
        const key = valueOf(values[state.color]);
        const hash = [...key].reduce((total, char) => (total * 31 + char.charCodeAt(0)) >>> 0, 0);
        row.dataset.color = String(hash % 6);
      }
      for (const { label, index } of visible) {
        const cell = element(index === 0 ? "th" : "td");
        if (index === 0) cell.scope = "row";
        cell.setAttribute("role", index === 0 ? "rowheader" : "cell");
        const inlineLabel = element("span", label, "acc-data-table-cell-label");
        inlineLabel.setAttribute("aria-hidden", "true");
        const value = element("div", "", "acc-data-table-cell-value");
        value.append(values[index] ?? "");
        cell.append(inlineLabel, value);
        row.append(cell);
      }
    }
  }
  return table;
}


/** Mounts a controlled table in the browser. Dispose it when the owning view unmounts. */
export function mountServerDataTable<RowData>(host: HTMLElement, options: ServerDataTableOptions<RowData>): () => void {
  const { caption, columns, provider, cells, initialQuery = { page: 0, pageSize: 10 }, hideCaption } = options;
  const filterDebounceMs = options.filterDebounceMs ?? 250;
  const ids = columns.map(column => column.id);
  const sortable = new Set(columns.filter(column => column.sortable !== false).map(column => column.id));
  const pageSizes = [...new Set([...(options.pageSizes ?? [10, 25, 50]), initialQuery.pageSize])].sort((a, b) => a - b);
  if (!ids.length || ids.some(id => !id.trim()) || new Set(ids).size !== ids.length
      || pageSizes.some(size => !Number.isSafeInteger(size) || size < 1)
      || !Number.isSafeInteger(filterDebounceMs) || filterDebounceMs < 0 || filterDebounceMs > 2_147_483_647
      || !Number.isSafeInteger(initialQuery.page) || initialQuery.page < 0
      || (initialQuery.sort && !sortable.has(initialQuery.sort.column))
      || (options.filterable === false && initialQuery.filter)) {
    throw new RangeError("Invalid server table columns, capabilities, or initial query");
  }

  let lastFilter = initialQuery.filter;
  const table = createTable<RowData>({
    async load(query, signal) {
      try {
        const filterChanged = lastFilter !== query.filter;
        lastFilter = query.filter;
        if (filterChanged && filterDebounceMs > 0) {
          await new Promise<void>((resolve, reject) => {
            const timer = globalThis.setTimeout(() => {
              signal.removeEventListener("abort", abort);
              resolve();
            }, filterDebounceMs);
            function abort() {
              globalThis.clearTimeout(timer);
              reject(signal.reason);
            }
            signal.addEventListener("abort", abort, { once: true });
          });
        }
        signal.throwIfAborted();
        const result = await provider.load(query, signal);
        if (!Number.isSafeInteger(result.total) || result.total < 0 || result.rows.length > query.pageSize
            || result.rows.length > Math.max(0, result.total - query.page * query.pageSize)) {
          throw new Error("Invalid server table page");
        }
        return result;
      } catch (error) {
        throw error instanceof Error ? error : new Error("Could not load server table");
      }
    },
  }, initialQuery);
  const frame = createDataTableView(hideCaption ?? false, {
    ids, sortable, pageSizes, filterable: options.filterable !== false,
    read() {
      const { query, page, loading, error } = table.getSnapshot();
      return { query, rows: page?.rows.map(cells) ?? [], total: page?.total, loading, failed: error !== undefined };
    },
    load: query => { void table.load(query); },
    onRender(render) {
      table.subscribe(() => {
        const { page, query } = table.getSnapshot();
        const lastIndex = Math.max(0, Math.ceil((page?.total ?? 0) / query.pageSize) - 1);
        if (page && query.page > lastIndex) {
          void table.load({ ...query, page: lastIndex });
          return;
        }
        render();
      });
    },
  })(caption, columns.map(column => column.label), []);
  host.replaceChildren(frame);
  void table.load();
  return () => {
    table.dispose();
    frame.remove();
  };
}
