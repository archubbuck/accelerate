export type AdminSection = "access" | "audit" | "logs";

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
}

const sections: ReadonlyArray<[AdminSection, string]> = [
  ["access", "Access management"], ["audit", "Audit history"], ["logs", "Logs"],
];
const tag = "acc-admin-console";

/** Register explicitly from a browser entry point. Safe to import during SSR. */
export function registerAdminConsole(): void {
  if (typeof customElements === "undefined" || customElements.get(tag)) return;

  class AccelerateAdminConsole extends HTMLElement implements AdminConsoleElement {
    private currentClient: AdminConsoleClient | null = null;
    private section: AdminSection = "access";
    private lifetime?: AbortController;

    get client(): AdminConsoleClient | null {
      return this.currentClient;
    }

    set client(client: AdminConsoleClient | null) {
      if (client === this.currentClient) return;
      this.currentClient = client;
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

    disconnectedCallback(): void {
      this.lifetime?.abort();
      this.replaceChildren();
    }

    private render(): void {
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

      if (this.section === "access" && client.access) renderAccess(panel, client.access, signal);
      if (this.section === "audit" && client.audit) renderAudit(panel, client.audit, signal);
      if (this.section === "logs" && client.logs) renderLogs(panel, client.logs, signal);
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

function table(caption: string, columns: string[], rows: readonly (readonly (string | HTMLElement)[])[]): HTMLElement {
  if (!rows.length) return element("p", "No results.");
  const region = element("div", "", "acc-table-container");
  region.setAttribute("role", "region");
  region.setAttribute("aria-label", caption);
  region.tabIndex = 0;
  const node = element("table", "", "acc-table");
  node.setAttribute("role", "table");
  const tableCaption = node.createCaption();
  tableCaption.className = "acc-table-caption-hidden";
  tableCaption.textContent = caption;
  const head = node.createTHead();
  head.setAttribute("role", "rowgroup");
  const header = head.insertRow();
  header.setAttribute("role", "row");
  for (const column of columns) {
    const heading = element("th", column);
    heading.scope = "col";
    heading.setAttribute("role", "columnheader");
    header.append(heading);
  }
  const body = node.createTBody();
  body.setAttribute("role", "rowgroup");
  for (const cells of rows) {
    const row = body.insertRow();
    row.setAttribute("role", "row");
    for (const [index, value] of cells.entries()) {
      const cell = index === 0 ? element("th") : element("td");
      if (index === 0) cell.scope = "row";
      cell.setAttribute("role", index === 0 ? "rowheader" : "cell");
      const label = element("span", columns[index], "acc-admin-cell-label");
      label.setAttribute("aria-hidden", "true");
      const content = element("div", "", "acc-admin-cell-value");
      content.append(value);
      cell.append(label, content);
      row.append(cell);
    }
  }
  region.append(node);
  return region;
}

function renderAccess(panel: HTMLElement, access: NonNullable<AdminConsoleClient["access"]>, signal: AbortSignal): void {
  const feedback = status();
  const content = element("div", "", "acc-admin-panel");
  let pending = false;
  panel.append(feedback, content);

  async function load(announcement = ""): Promise<void> {
    feedback.textContent = "Loading access settings…";
    try {
      const snapshot = await access.load(signal);
      if (signal.aborted) return;
      renderSnapshot(snapshot);
      feedback.textContent = announcement;
    } catch {
      if (signal.aborted) return;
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
    const heading = element("h2", "Roles and permissions");
    heading.tabIndex = -1;
    const permissionRows = snapshot.roles.map(role => [
      role.name + (role.active ? "" : " (inactive)"),
      ...permissions.map(([permission, label]) => {
        const granted = role.permissions.includes(permission);
        if (!access.apply || role.managed === false) return granted ? "Granted" : "Denied";
        const control = button(granted ? "Granted" : "Denied", () => {
          void apply({ type: "permission", roleId: role.id, permission, granted: !granted });
        });
        control.setAttribute("aria-label", (granted ? "Revoke" : "Grant") + " " + label + " for " + role.name);
        return control;
      }),
    ]);
    content.replaceChildren(heading, table("Permission matrix", ["Role", ...permissions.map(([, label]) => label)], permissionRows));
    if (access.apply) {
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

    const assignmentRows = snapshot.users.map(user => [
      user.name, user.roleIds.map(id => roleNames.get(id) ?? id).join(", ") || "Unassigned",
    ]);
    content.append(element("h2", "Role assignments"), table("Assigned roles", ["User", "Roles"], assignmentRows));
    if (access.apply && users.length && managedRoles.length) {
      const user = select(users);
      const role = select(managedRoles);
      const assignment = select([["assign", "Assign"], ["remove", "Remove"]]);
      content.append(form("Update assignment", [field("User", user), field("Role", role), field("Action", assignment)], () => {
        void apply({ type: "assignment", userId: user.value, roleId: role.value, assigned: assignment.value === "assign" });
      }));
    }

    if (users.length && permissions.length) {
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
}

function renderAudit(panel: HTMLElement, query: NonNullable<AdminConsoleClient["audit"]>, signal: AbortSignal): void {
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
  panel.append(button("Refresh audit history", () => { void load(); }), feedback, results);
  void load();
}

function renderLogs(panel: HTMLElement, query: NonNullable<AdminConsoleClient["logs"]>, signal: AbortSignal): void {
  const levels = ["trace", "debug", "info", "warn", "error", "fatal"];
  const level = select([["", "All levels"], ...levels.map(value => [value, value] as const)]);
  const since = input("datetime-local");
  const correlationId = input();
  const feedback = status();
  const results = element("div");
  let sequence = 0;
  const load = async () => {
    const request = ++sequence;
    feedback.textContent = "Loading logs…";
    results.replaceChildren();
    try {
      const entries = await query({
        level: level.value || undefined,
        since: since.value ? new Date(since.value).toISOString() : undefined,
        correlationId: correlationId.value.trim() || undefined,
      }, signal);
      if (signal.aborted || request !== sequence) return;
      results.replaceChildren(table("Logs", ["Time", "Level", "Service", "Message", "Request ID", "Trace ID"],
        entries.map(entry => [entry.timestamp, entry.level, entry.service, entry.message, entry.requestId ?? "", entry.traceId ?? ""])));
      feedback.textContent = "";
    } catch {
      if (!signal.aborted && request === sequence) feedback.textContent = "Could not load logs.";
    }
  };
  panel.append(form("Search logs", [field("Level", level), field("Since", since), field("Request or trace ID", correlationId)], () => {
    void load();
  }), feedback, results);
  void load();
}
