import { createDataTable, type DataTableView } from "./data-table.js";

export type AdminSection = "access" | "audit" | "logs";
type AdminAccessView = "roles" | "permissions" | "users" | "all";

export interface AdminAccessSnapshot {
  permissions: readonly { key: string; label: string }[];
  roles: readonly { id: string; name: string; active: boolean; managed?: boolean; permissions: readonly string[] }[];
  users: readonly { id: string; name: string; roleIds: readonly string[] }[];
}

export type AdminAccessChange =
  | { type: "create-role"; name: string; key: string }
  | { type: "role-status"; roleId: string; active: boolean }
  | { type: "permission"; roleId: string; permission: string; granted: boolean }
  | { type: "assignment"; userId: string; roleId: string; assigned: boolean };

export interface AdminAuditEntry {
  timestamp: string;
  actor: string;
  action: string;
  target: string;
}

export interface AdminLogEntry {
  timestamp: string;
  level: string;
  message: string;
  service: string;
  requestId?: string;
  traceId?: string;
}

export interface AdminLogQuery {
  level?: string;
  since?: string;
  correlationId?: string;
}

export interface AdminConsoleClient {
  access?: {
    load(signal: AbortSignal): Promise<AdminAccessSnapshot>;
    apply?(change: AdminAccessChange, signal: AbortSignal): Promise<void>;
    inspect(userId: string, permission: string, signal: AbortSignal): Promise<{
      allowed: boolean; reason: string; matchedRoles: readonly string[];
    }>;
  };
  audit?: (signal: AbortSignal) => Promise<readonly AdminAuditEntry[]>;
  logs?: (query: AdminLogQuery, signal: AbortSignal) => Promise<readonly AdminLogEntry[]>;
}

export interface AdminConsoleElement extends HTMLElement {
  client: AdminConsoleClient | null;
  refresh(): Promise<void>;
}

const sections: ReadonlyArray<[AdminSection, string]> = [
  ["access", "Access management"], ["audit", "Audit history"], ["logs", "Logs"],
];
const tag = "acc-admin-console";

/** Register explicitly from a browser entry point. Safe to import during SSR. */
export function registerAdminConsole(): void {
  if (typeof customElements === "undefined" || customElements.get(tag)) return;

  class AccelerateAdminConsole extends HTMLElement implements AdminConsoleElement {
    static observedAttributes = [
      "access-view", "hide-access-heading", "hide-permission-inspector", "hide-audit-refresh", "log-search",
    ];

    private currentClient: AdminConsoleClient | null = null;
    private table = createDataTable({ hideCaption: true });
    private section: AdminSection = "access";
    private lifetime?: AbortController;
    private reload?: () => Promise<void>;

    get client(): AdminConsoleClient | null {
      return this.currentClient;
    }

    set client(client: AdminConsoleClient | null) {
      if (client === this.currentClient) return;
      this.currentClient = client;
      this.table = createDataTable({ hideCaption: true });
      this.section = sections.find(([id]) => client?.[id])?.[0] ?? "access";
      if (this.isConnected) this.render();
    }

    connectedCallback(): void {
      // An app can assign the property before the custom element is registered.
      if (Object.hasOwn(this, "client")) {
        const client = this.client;
        Reflect.deleteProperty(this, "client");
        this.client = client;
      }
      this.render();
    }

    attributeChangedCallback(_name: string, previous: string | null, next: string | null): void {
      if (previous !== next && this.isConnected && this.currentClient) this.render();
    }

    async refresh(): Promise<void> {
      await this.reload?.();
    }

    disconnectedCallback(): void {
      this.reload = undefined;
      this.lifetime?.abort();
      this.replaceChildren();
    }

    private render(): void {
      this.reload = undefined;
      this.lifetime?.abort();
      const lifetime = new AbortController();
      this.lifetime = lifetime;
      const { signal } = lifetime;
      const main = element("section", "", "acc-shell-content acc-admin-console");
      main.setAttribute("aria-label", "Administration");
      this.replaceChildren(main);
      main.append(element("h1", "Administration"));
      const client = this.currentClient;
      const available = sections.filter(([id]) => client?.[id]);
      if (!client || !available.length) {
        main.append(element("p", "No administrative views are available."));
        return;
      }

      const layout = element("div", "", "acc-admin-layout");
      const navigation = element("nav", "", "acc-admin-nav");
      navigation.setAttribute("aria-label", "Administration views");
      for (const [id, label] of available) {
        const link = button(label, () => {
          this.section = id;
          this.render();
          this.querySelector<HTMLElement>("[aria-current='page']")?.focus();
        });
        if (id === this.section) {
          link.setAttribute("aria-current", "page");
          delete link.dataset.variant;
        }
        navigation.append(link);
      }
      const panel = element("section", "", "acc-admin-panel");
      panel.setAttribute("aria-label", available.find(([id]) => id === this.section)?.[1] ?? "Administration");
      layout.append(navigation, panel);
      main.append(layout);

      if (this.section === "access" && client.access) {
        const view = this.getAttribute("access-view");
        const accessView = view === "roles" || view === "permissions" || view === "users" ? view : "all";
        this.reload = renderAccess(panel, client.access, signal, this.table, accessView, {
          heading: !this.hasAttribute("hide-access-heading"),
          inspector: !this.hasAttribute("hide-permission-inspector"),
        });
      }
      if (this.section === "audit" && client.audit) {
        this.reload = renderAudit(panel, client.audit, signal, this.table, !this.hasAttribute("hide-audit-refresh"));
      }
      if (this.section === "logs" && client.logs) {
        this.reload = renderLogs(panel, client.logs, signal, this.table, this.getAttribute("log-search"));
      }
    }
  }

  customElements.define(tag, AccelerateAdminConsole);
}

function element<K extends keyof HTMLElementTagNameMap>(name: K, value = "", className = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(name);
  node.textContent = value;
  if (className) node.className = className;
  return node;
}

function button(label: string, action: () => void): HTMLButtonElement {
  const node = element("button", label, "acc-button");
  node.type = "button";
  node.dataset.variant = "secondary";
  node.addEventListener("click", action);
  return node;
}

function status(): HTMLParagraphElement {
  const node = element("p");
  node.setAttribute("role", "status");
  return node;
}

function field(label: string, control: HTMLInputElement | HTMLSelectElement): HTMLLabelElement {
  const node = element("label", "", "acc-field");
  control.className = "acc-field-input";
  node.append(element("span", label), control);
  return node;
}

function input(type = "text"): HTMLInputElement {
  const node = element("input");
  node.type = type;
  return node;
}

function select(options: Iterable<readonly [string, string]>): HTMLSelectElement {
  const node = element("select");
  for (const [value, label] of options) node.append(new Option(label, value));
  return node;
}

function form(label: string, fields: HTMLElement[], submit: () => void): HTMLFormElement {
  const node = element("form", "", "acc-admin-controls");
  const control = element("button", label, "acc-button");
  control.type = "submit";
  node.append(...fields, control);
  node.addEventListener("submit", event => {
    event.preventDefault();
    submit();
  });
  return node;
}

function renderAccess(
  panel: HTMLElement,
  access: NonNullable<AdminConsoleClient["access"]>,
  signal: AbortSignal,
  table: DataTableView,
  view: AdminAccessView,
  options: { heading: boolean; inspector: boolean },
) {
  const feedback = status();
  const content = element("div", "", "acc-admin-panel");
  let pending = false;
  let sequence = 0;
  panel.append(feedback, content);

  async function load(announcement = ""): Promise<void> {
    const request = ++sequence;
    feedback.textContent = "Loading access settings…";
    try {
      const snapshot = await access.load(signal);
      if (signal.aborted || request !== sequence) return;
      renderSnapshot(snapshot);
      feedback.textContent = announcement;
    } catch {
      if (signal.aborted || request !== sequence) return;
      content.replaceChildren(button("Reload access settings", () => { void load(); }));
      feedback.textContent = announcement
        ? announcement + " Access settings could not be reloaded."
        : "Could not load access settings.";
    }
  }

  async function apply(change: AdminAccessChange): Promise<void> {
    if (!access.apply || pending) return;
    pending = true;
    const active = document.activeElement;
    let saved = false;
    content.inert = true;
    feedback.textContent = "Saving access changes…";
    try {
      await access.apply(change, signal);
      if (!signal.aborted) {
        await load("Access updated.");
        saved = true;
      }
    } catch {
      if (!signal.aborted) feedback.textContent = "Could not save access changes.";
    } finally {
      pending = false;
      content.inert = false;
      if (!signal.aborted) {
        if (saved) content.querySelector<HTMLElement>("h2, button")?.focus();
        else if (active instanceof HTMLElement && active.isConnected) active.focus();
      }
    }
  }

  function renderSnapshot(snapshot: AdminAccessSnapshot): void {
    const permissions = snapshot.permissions.map(({ key, label }) => [key, label] as const);
    const roles = snapshot.roles.map(({ id, name }) => [id, name] as const);
    const managedRoles = snapshot.roles.filter(role => role.managed !== false).map(({ id, name }) => [id, name] as const);
    const users = snapshot.users.map(({ id, name }) => [id, name] as const);
    const roleNames = new Map(roles);
    const showPermissions = view === "all" || view === "permissions";
    const showRoles = view === "all" || view === "roles";
    const showUsers = view === "all" || view === "users";
    const title = { all: "Roles and permissions", roles: "Roles", permissions: "Permission matrix", users: "User role assignments" }[view];
    content.replaceChildren();
    if (options.heading) {
      const heading = element("h2", title);
      heading.tabIndex = -1;
      content.append(heading);
    }
    if (view === "roles") {
      content.append(table("Roles", ["Role", "Key", "Status"], snapshot.roles.map(role => [
        role.name, role.id, role.active ? "Active" : "Inactive",
      ])));
    }
    if (showPermissions) {
      function permissionCell(role: AdminAccessSnapshot["roles"][number], permission: string, label: string) {
        const granted = role.permissions.includes(permission);
        if (!access.apply || role.managed === false) return granted ? "Granted" : "Denied";
        const control = button(granted ? "Granted" : "Denied", () => {
          void apply({ type: "permission", roleId: role.id, permission, granted: !granted });
        });
        control.setAttribute("aria-label", (granted ? "Revoke" : "Grant") + " " + label + " for " + role.name);
        return control;
      }
      const roleTitle = (role: AdminAccessSnapshot["roles"][number]) => role.name + (role.active ? "" : " (inactive)");
      if (view === "permissions") {
        const rows = permissions.map(([key, label]) => [
          label, key, ...snapshot.roles.map(role => permissionCell(role, key, label)),
        ]);
        content.append(table("Permission matrix", ["Permission", "Key", ...snapshot.roles.map(roleTitle)], rows));
      } else {
        const rows = snapshot.roles.map(role => [
          roleTitle(role), ...permissions.map(([key, label]) => permissionCell(role, key, label)),
        ]);
        content.append(table("Permission matrix", ["Role", ...permissions.map(([, label]) => label)], rows));
      }
    }
    if (showRoles && access.apply) {
      const name = input();
      const key = input();
      name.required = key.required = true;
      content.append(form("Create role", [field("Role name", name), field("Role key", key)], () => {
        void apply({ type: "create-role", name: name.value.trim(), key: key.value.trim() });
      }));
      if (managedRoles.length) {
        const role = select(managedRoles);
        const state = select([["active", "Active"], ["inactive", "Inactive"]]);
        content.append(form("Update role status", [field("Role", role), field("New status", state)], () => {
          void apply({ type: "role-status", roleId: role.value, active: state.value === "active" });
        }));
      }
    }

    if (showUsers) {
      const assignmentRows = snapshot.users.map(user => [
        user.name, ...(view === "users" ? [user.id] : []),
        user.roleIds.map(id => roleNames.get(id) ?? id).join(", ") || "Unassigned",
      ]);
      if (view === "all") content.append(element("h2", "Role assignments"));
      content.append(table("Assigned roles", view === "users" ? ["User", "User ID", "Roles"] : ["User", "Roles"], assignmentRows));
    }
    if (showUsers && access.apply && users.length && managedRoles.length) {
      const user = select(users);
      const role = select(managedRoles);
      const assignment = select([["assign", "Assign"], ["remove", "Remove"]]);
      content.append(form("Update assignment", [field("User", user), field("Role", role), field("Action", assignment)], () => {
        void apply({ type: "assignment", userId: user.value, roleId: role.value, assigned: assignment.value === "assign" });
      }));
    }

    if (showPermissions && options.inspector && users.length && permissions.length) {
      const user = select(users);
      const permission = select(permissions);
      const result = status();
      let sequence = 0;
      content.append(element("h2", "Permission inspector"), form(
        "Check permission", [field("User", user), field("Permission", permission)], () => {
          const request = ++sequence;
          result.textContent = "Checking permission…";
          void access.inspect(user.value, permission.value, signal).then(decision => {
            if (signal.aborted || sequence !== request) return;
            const matched = decision.matchedRoles.join(", ");
            result.textContent = (decision.allowed ? "Granted" : "Denied") + " · " + decision.reason + (matched ? " · " + matched : "");
          }).catch(() => {
            if (!signal.aborted && sequence === request) result.textContent = "Could not check permission.";
          });
        },
      ), result);
    }
  }

  void load();
  return load;
}

function renderAudit(
  panel: HTMLElement, query: NonNullable<AdminConsoleClient["audit"]>, signal: AbortSignal,
  table: DataTableView, showRefresh: boolean,
) {
  const feedback = status();
  const results = element("div");
  let sequence = 0;
  const load = async () => {
    const request = ++sequence;
    feedback.textContent = "Loading audit history…";
    try {
      const entries = await query(signal);
      if (signal.aborted || request !== sequence) return;
      results.replaceChildren(table("Audit history", ["Time", "Actor", "Action", "Target"],
        entries.map(entry => [entry.timestamp, entry.actor, entry.action, entry.target])));
      feedback.textContent = "";
    } catch {
      if (!signal.aborted && request === sequence) feedback.textContent = "Could not load audit history.";
    }
  };
  if (showRefresh) panel.append(button("Refresh audit history", () => { void load(); }));
  panel.append(feedback, results);
  void load();
  return load;
}

function renderLogs(
  panel: HTMLElement, query: NonNullable<AdminConsoleClient["logs"]>, signal: AbortSignal,
  table: DataTableView, searchMode: string | null,
) {
  const levels = ["trace", "debug", "info", "warn", "error", "fatal"];
  const fullSearch = searchMode !== "correlation" && searchMode !== "none";
  const level = fullSearch ? select([["", "All levels"], ...levels.map(value => [value, value] as const)]) : null;
  const since = fullSearch ? input("datetime-local") : null;
  const correlationId = searchMode === "none" ? null : input();
  const feedback = status();
  const results = element("div");
  let sequence = 0;
  const load = async () => {
    const request = ++sequence;
    feedback.textContent = "Loading logs…";
    results.replaceChildren();
    try {
      const entries = await query({
        level: level?.value || undefined,
        since: since?.value ? new Date(since.value).toISOString() : undefined,
        correlationId: correlationId?.value.trim() || undefined,
      }, signal);
      if (signal.aborted || request !== sequence) return;
      results.replaceChildren(table("Logs", ["Time", "Level", "Service", "Message", "Request ID", "Trace ID"],
        entries.map(entry => [entry.timestamp, entry.level, entry.service, entry.message, entry.requestId ?? "", entry.traceId ?? ""])));
      feedback.textContent = "";
    } catch {
      if (!signal.aborted && request === sequence) feedback.textContent = "Could not load logs.";
    }
  };
  if (correlationId) {
    const fields = [field("Request or trace ID", correlationId)];
    if (level && since) fields.unshift(field("Level", level), field("Since", since));
    panel.append(form("Search logs", fields, () => { void load(); }));
  }
  panel.append(feedback, results);
  void load();
  return load;
}
