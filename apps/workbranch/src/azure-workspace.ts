import { computed, Injectable, signal } from '@angular/core';
import type { Clerk } from '@clerk/clerk-js';
import { CARD_HEIGHT, CARD_WIDTH, type Board, type Point, type WorkItem } from './board';
import { builtInTypes, type WorkItemType } from './work-item-types';

interface Connection { id: string; organization: string; project: string }
interface AzureItem {
  id: number;
  title: string;
  type: string;
  state: string;
  priority: string;
  parentId: number | null;
  parentUnavailable: boolean;
  url: string;
}
interface AzureBoard {
  items: AzureItem[];
  types: { name: string; states: string[] }[];
  limit: number;
  limited: boolean;
  omitted: boolean;
}

export interface AzureAssignee {
  name: string;
  account: string;
}

export interface AzureDetailField {
  referenceName: string;
  label: string;
  value: string | null;
  edit?: {
    kind: 'text' | 'multiline' | 'integer' | 'number' | 'boolean' | 'date' | 'identity';
    value: string | null;
    required: boolean;
    choices: string[];
    assignees?: AzureAssignee[];
  };
}

export interface AzureItemDetails {
  revision: number | null;
  fields: AzureDetailField[];
}

export interface AzureFieldChange {
  referenceName: string;
  value: string | null;
}

const EMPTY: Board = { items: [], types: [], nextNumber: 1 };
const ENDPOINT = '/api/azure-boards';
const ERRORS: Record<string, string> = {
  invalid_connection: 'Check the organization name, project name, and personal access token.',
  azure_access: 'Azure Boards denied access. Check the token’s expiration, Work Items scope, and project permissions.',
  azure_identity_access: 'Azure Boards could not search identities with this PAT. Add Identity (Read) to the same PAT, or enter an exact account or email.',
  invalid_assignee_search: 'Enter between 2 and 128 characters to search for a person.',
  azure_write_access: 'Azure Boards denied the save. Check your edit permissions and the PAT’s Work Items (Read & write) scope in Settings.',
  azure_revision_conflict: 'This work item changed in Azure Boards. Review the latest fields before saving again.',
  azure_field_rules: 'Azure rejected the changes. Check required fields, allowed values, and state transition rules.',
  invalid_edit: 'Check the values entered for the edited fields.',
  azure_save_uncertain: 'Workbranch could not confirm the save. Review the latest fields before trying again.',
  azure_not_found: 'Azure Boards could not find this project or work item with your current access.',
  azure_throttled: 'Azure Boards is limiting requests. Try again shortly.',
  azure_unavailable: 'Azure Boards is temporarily unavailable. Try again shortly.',
  connection_changed: 'This connection changed. Open Integrations to reload it.',
  sign_in: 'Your Workbranch session has ended. Sign in again.',
  not_configured: 'Azure Boards is unavailable on this deployment.',
  integration_error: 'Workbranch could not complete the request. Try again.',
};

export class AzureApiError extends Error {
  constructor(readonly code: string) {
    super(ERRORS[code] ?? ERRORS['integration_error']);
  }
}

@Injectable({ providedIn: 'root' })
export class AzureWorkspace {
  private clerk?: Clerk;
  private starting?: Promise<void>;
  private generation = 0;
  private boardWrite = 0;
  private identity = '';
  private readonly snapshot = signal<AzureBoard | null>(null);
  private readonly positions = signal<Record<string, Point>>({});
  private readonly selected = signal(true);
  readonly configured = signal<boolean | null>(null);
  readonly connection = signal<Connection | null>(null);
  readonly signedIn = signal(false);
  readonly connectionLoading = signal(false);
  readonly saving = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly connectionError = signal('');
  readonly signInError = signal('');
  readonly lastRefresh = signal<Date | null>(null);
  readonly active = computed(() => !!this.connection() && this.selected());
  readonly resolvingSource = computed(() => this.configured() === null ||
    (!this.connection() && this.connectionLoading()));
  readonly scope = computed(() => {
    const connection = this.connection();
    return this.active() && connection ? JSON.stringify([this.identity, connection.organization, connection.project]) : '';
  });
  readonly limits = computed(() => this.snapshot());
  readonly states = computed(() => this.snapshot()?.types.flatMap(type => type.states) ?? []);
  readonly board = computed<Board>(() => {
    const source = this.snapshot();
    if (!source) return EMPTY;
    const starters = builtInTypes();
    const types = [...new Set([...source.types.map(type => type.name), ...source.items.map(item => item.type)])].map(name => ({
      ...(starters.find(type => type.id === name) ?? starters.find(type => type.id === 'Task') as WorkItemType),
      id: name, name, fields: [],
    }));
    const byId = new Map(source.items.map(item => [item.id, item]));
    const levels = new Map<number, AzureItem[]>();
    const positions = this.positions();
    for (const item of source.items) {
      let level = 0;
      const seen = new Set([item.id]);
      let parent = item.parentId;
      while (parent !== null && !seen.has(parent)) {
        seen.add(parent);
        level++;
        parent = byId.get(parent)?.parentId ?? null;
      }
      const row = levels.get(level) ?? [];
      row.push(item);
      levels.set(level, row);
    }
    const items: WorkItem[] = [];
    const columns = 8;
    let rowOffset = 0;
    for (const [, row] of [...levels].sort(([a], [b]) => a - b)) {
      for (const [index, item] of row.entries()) {
        const id = String(item.id);
        const point = positions[id] ?? {
          x: (index % columns) * (CARD_WIDTH + 40),
          y: (rowOffset + Math.floor(index / columns)) * (CARD_HEIGHT + 62),
        };
        items.push({
          ...point, id, number: item.id, title: item.title, type: item.type, status: item.state, priority: item.priority,
          parentId: item.parentId === null ? '' : String(item.parentId), description: '', customValues: {},
          azure: { url: item.url, parentUnavailable: item.parentUnavailable },
        });
      }
      rowOffset += Math.ceil(row.length / columns);
    }
    const order = new Map(source.items.map((item, index) => [item.id, index]));
    items.sort((a, b) => order.get(a.number)! - order.get(b.number)!);
    return { items, types, nextNumber: 1 };
  });

  start(): Promise<void> {
    this.starting ??= this.init();
    return this.starting;
  }

  private async init(): Promise<void> {
    try {
      const response = await fetch(ENDPOINT + '?action=config', { cache: 'no-store' });
      if (!response.ok) throw new Error();
      const config = await response.json() as { publishableKey: string | null };
      if (!config.publishableKey) {
        this.configured.set(false);
        return;
      }
      const { Clerk } = await import('@clerk/clerk-js');
      const clerk = new Clerk(config.publishableKey);
      this.clerk = clerk;
      await clerk.load();
      this.configured.set(true);
      clerk.addListener(resources => this.identityChanged(resources.session?.user.id ?? ''));
      this.identityChanged(clerk.session?.user.id ?? '');
    } catch {
      this.configured.set(false);
    }
  }

  async signIn(): Promise<void> {
    await this.start();
    this.signInError.set('');
    try {
      if (!this.clerk) throw new Error('Clerk is unavailable');
      const redirectUrl = new URL('/settings/integrations', window.location.origin).href;
      await this.clerk.redirectToSignIn({ redirectUrl });
    } catch {
      this.signInError.set('Workbranch could not open sign-in. Try again.');
    }
  }

  async signOut(): Promise<void> {
    await this.clerk?.signOut();
    this.identityChanged('');
  }

  private identityChanged(identity: string): void {
    if (identity === this.identity) return;
    this.identity = identity;
    this.signedIn.set(!!identity);
    this.saving.set(false);
    this.connectionError.set('');
    this.setConnection(null);
    this.connectionLoading.set(!!identity);
    if (identity) void this.loadConnection();
  }

  async loadConnection(): Promise<void> {
    const owner = this.identity;
    this.connectionLoading.set(true);
    this.connectionError.set('');
    try {
      const { connection } = await this.request<{ connection: Connection | null }>('connection');
      if (owner !== this.identity) return;
      this.setConnection(connection);
      await this.refresh();
    } catch (error) {
      if (owner === this.identity) this.connectionError.set(this.message(error));
    } finally {
      if (owner === this.identity) this.connectionLoading.set(false);
    }
  }

  async save(organization: string, project: string, pat: string): Promise<boolean> {
    if (this.saving()) return false;
    const owner = this.identity;
    this.saving.set(true);
    this.connectionError.set('');
    try {
      const { connection } = await this.request<{ connection: Connection }>('connection', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ organization, project, pat }),
      });
      if (owner !== this.identity) return false;
      this.selected.set(true);
      this.setConnection(connection);
      void this.refresh();
      return true;
    } catch (error) {
      if (owner === this.identity) this.connectionError.set(this.message(error));
      return false;
    } finally {
      if (owner === this.identity) this.saving.set(false);
    }
  }

  async disconnect(): Promise<void> {
    if (this.saving()) return;
    const owner = this.identity;
    this.saving.set(true);
    this.connectionError.set('');
    try {
      await this.request('connection', { method: 'DELETE' });
      if (owner === this.identity) this.setConnection(null);
    } catch (error) {
      if (owner === this.identity) this.connectionError.set(this.message(error));
    } finally {
      if (owner === this.identity) this.saving.set(false);
    }
  }

  select(connected: boolean): void {
    this.selected.set(connected);
    if (connected) void this.refresh();
  }

  async refresh(): Promise<void> {
    const connection = this.connection();
    if (!connection || !this.active() || this.busy()) return;
    const generation = this.generation;
    const boardWrite = this.boardWrite;
    this.busy.set(true);
    this.error.set('');
    try {
      const board = await this.request<AzureBoard>('board&connection=' + connection.id);
      if (generation === this.generation && boardWrite === this.boardWrite) {
        this.snapshot.set(board);
        this.lastRefresh.set(new Date());
      }
    } catch (error) {
      if (generation !== this.generation || boardWrite !== this.boardWrite) return;
      if (error instanceof AzureApiError && ['sign_in', 'azure_access', 'azure_not_found', 'connection_changed'].includes(error.code)) {
        this.snapshot.set(null);
        this.lastRefresh.set(null);
      }
      this.error.set(this.message(error));
    } finally {
      if (generation === this.generation) this.busy.set(false);
    }
  }

  async details(id: string): Promise<AzureItemDetails> {
    const connection = this.connection();
    if (!connection || !this.active()) throw new AzureApiError('connection_changed');
    const result = await this.request<AzureItemDetails>('item&connection=' + connection.id + '&id=' + encodeURIComponent(id));
    if (this.connection()?.id !== connection.id) throw new AzureApiError('connection_changed');
    return result;
  }

  async listTags(signal: AbortSignal): Promise<string[]> {
    const connection = this.connection();
    if (!connection || !this.active()) throw new AzureApiError('connection_changed');
    const result = await this.request<{ tags: string[] }>('tags&connection=' + connection.id, { signal });
    if (this.connection()?.id !== connection.id) throw new AzureApiError('connection_changed');
    return result.tags;
  }

  async searchAssignees(query: string, signal: AbortSignal): Promise<AzureAssignee[]> {
    const connection = this.connection();
    if (!connection || !this.active()) throw new AzureApiError('connection_changed');
    const result = await this.request<{ assignees: AzureAssignee[] }>(
      'assignees&connection=' + connection.id + '&q=' + encodeURIComponent(query), { signal },
    );
    if (this.connection()?.id !== connection.id) throw new AzureApiError('connection_changed');
    return result.assignees;
  }

  async saveDetails(id: string, revision: number, changes: AzureFieldChange[]): Promise<AzureItemDetails> {
    const connection = this.connection();
    if (!connection || !this.active()) throw new AzureApiError('connection_changed');
    const result = await this.request<AzureItemDetails & {
      summary: Pick<AzureItem, 'title' | 'state' | 'priority'>;
    }>('item&connection=' + connection.id + '&id=' + encodeURIComponent(id), {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision, changes }),
    });
    if (this.connection()?.id !== connection.id) throw new AzureApiError('connection_changed');
    this.boardWrite++;
    this.snapshot.update(board => board ? {
      ...board, items: board.items.map(item => String(item.id) === id ? { ...item, ...result.summary } : item),
    } : board);
    return result;
  }

  move(id: string, point: Point): void {
    this.positions.update(current => ({ ...current, [id]: point }));
    try {
      localStorage.setItem('workbranch.azure.positions.' + this.scope(), JSON.stringify(this.positions()));
    } catch {
      // In-memory layout remains usable when browser storage is unavailable.
    }
  }

  private setConnection(connection: Connection | null): void {
    this.generation++;
    this.connection.set(connection);
    this.snapshot.set(null);
    this.lastRefresh.set(null);
    this.error.set('');
    this.busy.set(false);
    this.positions.set({});
    if (!connection) return;
    try {
      const scope = JSON.stringify([this.identity, connection.organization, connection.project]);
      const saved = JSON.parse(localStorage.getItem('workbranch.azure.positions.' + scope) ?? '{}');
      const entries = Object.entries(saved).filter(([, point]) =>
        typeof point === 'object' && point !== null && 'x' in point && 'y' in point &&
        Number.isFinite(point.x) && Number.isFinite(point.y));
      this.positions.set(Object.fromEntries(entries) as Record<string, Point>);
    } catch {
      // Use the default layout if preferences cannot be loaded.
    }
  }

  private async request<T>(action: string, init: RequestInit = {}): Promise<T> {
    const token = await this.clerk?.session?.getToken();
    if (!token) throw new AzureApiError('sign_in');
    const headers = new Headers(init.headers);
    headers.set('Authorization', 'Bearer ' + token);
    const response = await fetch(ENDPOINT + '?action=' + action, { ...init, headers, cache: 'no-store', redirect: 'error' });
    const data = await response.json();
    if (!response.ok) throw new AzureApiError(data.error);
    return data as T;
  }

  private message(error: unknown): string {
    return error instanceof AzureApiError ? error.message : ERRORS['integration_error'];
  }
}
