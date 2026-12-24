import type { ServerDataTableOptions } from "@acceleratorsdk/ui/data-table";

export type View = "my-work" | "team-queue";
type WorkItem = { id: string; title: string; status: string };

export function workItems(view: View): ServerDataTableOptions<WorkItem> {
  return {
    caption: view === "my-work" ? "My Work" : "Team Queue",
    columns: [{ id: "title", label: "Work item" }, { id: "status", label: "Status" }],
    initialQuery: { page: 0, pageSize: 2 },
    pageSizes: [2, 4],
    provider: {
      async load(query, signal) {
        const params = new URLSearchParams({ page: String(query.page), size: String(query.pageSize) });
        if (query.sort) {
          params.set("sort", query.sort.column);
          params.set("direction", query.sort.direction);
        }
        if (query.filter) params.set("filter", query.filter);
        const response = await fetch("/api/" + view + "?" + params, { signal });
        if (!response.ok) throw new Error("Could not load work items");
        return response.json();
      },
    },
    cells(item) {
      const title = document.createElement("a");
      title.href = "/items/" + encodeURIComponent(item.id);
      title.textContent = item.title;
      return [title, item.status];
    },
  };
}
