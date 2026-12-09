// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerAdminConsole, type AdminConsoleClient, type AdminConsoleElement } from "./admin-console";

const snapshot = {
  permissions: [{ key: "board.edit", label: "Edit boards" }],
  roles: [{ id: "editor", name: "Editor", active: true, permissions: ["board.edit"] }],
  users: [{ id: "alex", name: "Alex", roleIds: ["editor"] }],
};

function mount(client: AdminConsoleClient): AdminConsoleElement {
  registerAdminConsole();
  const console = document.createElement("acc-admin-console") as AdminConsoleElement;
  console.client = client;
  document.body.append(console);
  return console;
}

function click(root: HTMLElement, label: string): void {
  const control = [...root.querySelectorAll("button")].find(button =>
    (button.getAttribute("aria-label") ?? button.textContent) === label,
  );
  if (!control) throw new Error("Missing control: " + label);
  control.click();
}

afterEach(() => document.body.replaceChildren());

describe("administration console", () => {
  it("reads roles and delegates permission edits, assignments, and inspection to the client", async () => {
    const access = {
      load: vi.fn().mockResolvedValue(snapshot),
      apply: vi.fn().mockResolvedValue(undefined),
      inspect: vi.fn().mockResolvedValue({ allowed: true, reason: "GRANTED", matchedRoles: ["Editor"] }),
    };
    const root = mount({ access });
    await vi.waitFor(() => expect(root.textContent).toContain("Permission matrix"));
    const sidebar = root.querySelector(".acc-admin-layout > nav")!;
    expect(sidebar.querySelector('[aria-current="page"]')?.textContent).toBe("Access management");
    expect(root.querySelector('div[aria-label="Permission matrix"] .acc-table-caption-hidden')?.textContent).toBe("Permission matrix");
    click(root, "Revoke Edit boards for Editor");
    await vi.waitFor(() => expect(access.load).toHaveBeenCalledTimes(2));
    expect(access.apply).toHaveBeenCalledWith({
      type: "permission", roleId: "editor", permission: "board.edit", granted: false,
    }, expect.any(AbortSignal));
    await vi.waitFor(() => expect(root.textContent).toContain("Access updated."));
    click(root, "Update assignment");
    await vi.waitFor(() => expect(access.load).toHaveBeenCalledTimes(3));
    expect(access.apply).toHaveBeenLastCalledWith({
      type: "assignment", userId: "alex", roleId: "editor", assigned: true,
    }, expect.any(AbortSignal));
    await vi.waitFor(() => expect(root.textContent).toContain("Access updated."));
    click(root, "Check permission");
    await vi.waitFor(() => expect(root.textContent).toContain("Granted · GRANTED · Editor"));
    expect(access.inspect).toHaveBeenCalledWith("alex", "board.edit", expect.any(AbortSignal));
  });

  it("renders the requested access view and keeps its controls scoped to that view", async () => {
    const root = mount({ access: {
      load: async () => snapshot,
      apply: vi.fn().mockResolvedValue(undefined),
      inspect: vi.fn(),
    } });
    const expected = [
      { view: "roles", table: "Roles", controls: ["Create role", "Update role status"] },
      { view: "permissions", table: "Permission matrix", controls: ["Revoke Edit boards for Editor", "Check permission"] },
      { view: "users", table: "Assigned roles", controls: ["Update assignment"] },
    ];
    for (const { view, table, controls } of expected) {
      root.setAttribute("access-view", view);
      await vi.waitFor(() => {
        expect([...root.querySelectorAll("table caption")].map(caption => caption.textContent)).toEqual([table]);
        expect([...root.querySelectorAll(".acc-admin-panel > form button, tbody button")].map(button =>
          button.getAttribute("aria-label") ?? button.textContent,
        )).toEqual(controls);
      });
    }
  });

  it("omits configured controls while keeping the tables and correlation search", async () => {
    const timestamp = "2026-12-04T15:00:00Z";
    const logs = vi.fn().mockResolvedValue([{ timestamp, level: "info", service: "demo", message: "Saved" }]);
    const root = mount({
      access: { load: async () => snapshot, inspect: vi.fn() },
      audit: async () => [{ timestamp, actor: "Alex", action: "created", target: "board" }],
      logs,
    });
    root.setAttribute("access-view", "permissions");
    root.setAttribute("hide-access-heading", "");
    root.setAttribute("hide-permission-inspector", "");
    root.setAttribute("hide-audit-refresh", "");
    root.setAttribute("log-search", "correlation");

    await vi.waitFor(() => expect(root.querySelector("table caption")?.textContent).toBe("Permission matrix"));
    expect(root.querySelector(".acc-admin-panel h2, .acc-admin-controls")).toBeNull();

    click(root, "Audit history");
    await vi.waitFor(() => expect(root.querySelector("table caption")?.textContent).toBe("Audit history"));
    expect(root.querySelector(".acc-admin-layout > .acc-admin-panel > button")).toBeNull();

    click(root, "Logs");
    await vi.waitFor(() => expect(root.querySelector("table caption")?.textContent).toBe("Logs"));
    const search = root.querySelector(".acc-admin-controls")!;
    expect(search.querySelectorAll("label")).toHaveLength(1);
    expect(search.querySelector("label span")?.textContent).toBe("Request or trace ID");
    search.querySelector("input")!.value = "request-1";
    click(root, "Search logs");
    expect(logs).toHaveBeenLastCalledWith({
      level: undefined, since: undefined, correlationId: "request-1",
    }, expect.any(AbortSignal));

    root.setAttribute("log-search", "none");
    await vi.waitFor(() => expect(root.querySelector("table caption")?.textContent).toBe("Logs"));
    expect(root.querySelector(".acc-admin-controls")).toBeNull();
    expect(logs).toHaveBeenLastCalledWith({
      level: undefined, since: undefined, correlationId: undefined,
    }, expect.any(AbortSignal));
  });

  it("filters logs and renders returned text without interpreting markup", async () => {
    const logs = vi.fn().mockResolvedValue([{
      timestamp: "2026-12-04T15:00:00Z", service: "example", level: "error",
      message: "<img src=x>", requestId: "request-1",
    }]);
    const root = mount({ audit: async () => [], logs });
    click(root, "Logs");
    await vi.waitFor(() => expect(root.textContent).toContain("<img src=x>"));
    expect(document.activeElement).toBe(root.querySelector('nav [aria-current="page"]'));
    expect(root.querySelector('div[aria-label="Logs"] .acc-table-caption-hidden')?.textContent).toBe("Logs");
    const message = root.querySelector('[aria-label="Logs"].acc-table-container tbody td:nth-child(4)');
    expect(message?.querySelector('.acc-data-table-cell-label[aria-hidden="true"]')?.textContent).toBe("Message");
    expect(message?.querySelector(".acc-data-table-cell-value")?.textContent).toBe("<img src=x>");
    expect(root.querySelector("img")).toBeNull();
    root.querySelector("select")!.value = "error";
    root.querySelector("input[type=text]")!.value = " request-1 ";
    click(root, "Search logs");
    expect(logs).toHaveBeenLastCalledWith({
      level: "error", since: undefined, correlationId: "request-1",
    }, expect.any(AbortSignal));

    logs.mockResolvedValue([{ timestamp: "2026-12-04T16:00:00Z", service: "example", level: "error",
      message: "New log", requestId: "request-1" }]);
    await root.refresh();
    expect(logs).toHaveBeenLastCalledWith({
      level: "error", since: undefined, correlationId: "request-1",
    }, expect.any(AbortSignal));
    expect(root.textContent).toContain("New log");
  });

  it("sorts, filters, groups, colors, and hides columns independently", async () => {
    const root = mount({
      audit: async () => [{ timestamp: "2026-12-04T15:00:00Z", actor: "one", action: "created", target: "reviewer" }],
      logs: async () => [
        { timestamp: "2026-12-04T15:00:00Z", level: "warn", service: "example", message: "warning" },
        { timestamp: "2026-12-04T16:00:00Z", level: "info", service: "example", message: "info" },
      ],
    });
    click(root, "Logs");
    await vi.waitFor(() => expect(root.querySelector('table caption')?.textContent).toBe("Logs"));
    const choose = (label: string, value: string) => {
      const select = root.querySelector<HTMLSelectElement>('select[aria-label="' + label + '"]')!;
      select.value = value;
      select.dispatchEvent(new Event("change"));
    };
    click(root, "Sort");
    click(root, "+ Add sort");
    choose("Sort direction 1", "desc");
    expect(root.querySelector("tbody tr .acc-data-table-cell-value")?.textContent).toBe("2026-12-04T16:00:00Z");
    click(root, "Group");
    choose("Group by", "1");
    expect([...root.querySelectorAll(".acc-data-table-group")].map(heading => heading.textContent)).toEqual(["info · 1", "warn · 1"]);
    click(root, "Color");
    choose("Color rows by", "1");
    expect(root.querySelectorAll("tbody tr[data-color]")).toHaveLength(2);
    click(root, "Columns");
    const message = [...root.querySelectorAll(".acc-data-table-column")].find(label => label.textContent === "Message")!;
    message.querySelector("input")!.click();
    expect([...root.querySelectorAll("thead th")].map(header => header.textContent)).not.toContain("Message");
    click(root, "Filter");
    click(root, "+ Add filter");
    choose("Filter field 1", "1");
    const input = root.querySelector<HTMLInputElement>('input[aria-label="Filter value 1"]')!;
    input.value = "warn";
    input.dispatchEvent(new Event("input"));
    expect(root.querySelector(".acc-data-table-count")?.textContent).toBe("1 of 2 rows");
    click(root, "Audit history");
    await vi.waitFor(() => expect(root.querySelector(".acc-data-table-count")?.textContent).toBe("1 row"));
    expect(root.querySelector(".acc-data-table-group")).toBeNull();
    click(root, "Logs");
    await vi.waitFor(() => expect(root.querySelector(".acc-data-table-count")?.textContent).toBe("1 of 2 rows"));
  });

  it("clears previous account data when the host replaces its client", async () => {
    let complete!: (value: typeof snapshot) => void;
    const load = vi.fn().mockImplementation(() => new Promise(resolve => { complete = resolve; }));
    const root = mount({ access: { load, inspect: vi.fn() } });
    const signal = load.mock.calls[0][0] as AbortSignal;
    root.client = { audit: async () => [] };
    complete(snapshot);
    expect(signal.aborted).toBe(true);
    await vi.waitFor(() => expect(root.textContent).toContain("No results."));
    expect(root.textContent).not.toContain("Alex");
    expect(root.textContent).not.toContain("Access management");
  });
});
