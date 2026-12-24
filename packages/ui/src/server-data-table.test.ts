// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { TablePage, TableQuery } from "@acceleratorsdk/ui/tables";
import { mountServerDataTable } from "./data-table.js";

const columns = [{ id: "title", label: "Work item" }];
const cells = (title: string) => [title];

function button(host: HTMLElement, text: string) {
  const match = [...host.querySelectorAll("button")].find(button => button.textContent === text);
  if (!match) throw new Error("Button unavailable: " + text);
  return match;
}

describe("the server-backed managed table", () => {
  it("cancels stale requests and leaves the provider's row order intact", async () => {
    const host = document.createElement("div");
    const pending: Array<{ query: TableQuery; signal: AbortSignal; resolve(page: TablePage<string>): void }> = [];
    const dispose = mountServerDataTable(host, {
      caption: "My Work", columns, cells,
      provider: {
        load: (query, signal) => new Promise(resolve => pending.push({ query, signal, resolve })),
      },
    });
    try {
      button(host, "Sort").click();
      const field = host.querySelector<HTMLSelectElement>('[aria-label="Sort field"]')!;
      field.value = "title";
      field.dispatchEvent(new Event("change"));
      expect(pending[0].signal.aborted).toBe(true);
      expect(pending[1].query.sort).toEqual({ column: "title", direction: "asc" });
      pending[1].resolve({ rows: ["Zulu", "Alpha"], total: 2 });
      pending[0].resolve({ rows: ["Stale"], total: 1 });
      await vi.waitFor(() => expect([...host.querySelectorAll("tbody tr")].map(row =>
        row.querySelector(".acc-data-table-cell-value")?.textContent,
      )).toEqual(["Zulu", "Alpha"]));
      expect(host.textContent).not.toContain("Stale");
    } finally {
      dispose();
    }
    expect(pending[1].signal.aborted).toBe(true);
    expect(host.childElementCount).toBe(0);
  });

  it("debounces a filter and keeps another mounted route independent", async () => {
    vi.useFakeTimers();
    const mine = document.createElement("div");
    const team = document.createElement("div");
    const mineLoad = vi.fn(async () => ({ rows: ["Mine"], total: 1 }));
    const teamLoad = vi.fn(async () => ({ rows: ["Team"], total: 1 }));
    const disposeMine = mountServerDataTable(mine, {
      caption: "My Work", columns, cells, provider: { load: mineLoad }, filterDebounceMs: 20,
    });
    const disposeTeam = mountServerDataTable(team, {
      caption: "Team Queue", columns, cells, provider: { load: teamLoad },
    });
    try {
      button(mine, "Filter").click();
      const filter = mine.querySelector<HTMLInputElement>('[aria-label="Filter rows"]')!;
      for (const term of ["m", "mi", "mine"]) {
        filter.value = term;
        filter.dispatchEvent(new Event("input"));
      }
      expect(mineLoad).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(20);
      expect(mineLoad).toHaveBeenCalledTimes(2);
      expect(mineLoad).toHaveBeenLastCalledWith(expect.objectContaining({ page: 0, filter: "mine" }), expect.any(AbortSignal));
      expect(teamLoad).toHaveBeenCalledTimes(1);
      expect(team.textContent).toContain("Team");
    } finally {
      disposeMine();
      disposeTeam();
      vi.useRealTimers();
    }
  });

  it("reloads the last valid page when the authorized total shrinks", async () => {
    const host = document.createElement("div");
    const load = vi.fn()
      .mockResolvedValueOnce({ rows: [], total: 1 })
      .mockResolvedValueOnce({ rows: ["Only result"], total: 1 });
    const dispose = mountServerDataTable(host, {
      caption: "Team Queue", columns, cells, provider: { load }, initialQuery: { page: 3, pageSize: 2 },
    });
    try {
      await vi.waitFor(() => expect(host.textContent).toContain("Only result"));
      expect(load.mock.calls.map(([query]) => query.page)).toEqual([3, 0]);
      expect(button(host, "Next page").disabled).toBe(true);
    } finally {
      dispose();
    }
  });
});
