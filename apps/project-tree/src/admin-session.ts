import { Injectable, signal } from '@angular/core';
import type { AdminConsoleClient, AdminLogQuery } from '../../../packages/ui/src/admin-console';

@Injectable({ providedIn: 'root' })
export class AdminSession {
  private token = '';
  private allowed = new Set<string>();
  private attempt = 0;
  private readonly current = signal<AdminConsoleClient | null>(null);
  readonly client = this.current.asReadonly();

  async connect(token: string, signal: AbortSignal): Promise<void> {
    this.disconnect();
    const attempt = this.attempt;
    const identity = await this.request<{ permissions: string[] }>(token, 'session', signal);
    if (attempt !== this.attempt || signal.aborted) return;
    this.token = token;
    this.allowed = new Set(identity.permissions);
    const self = this;
    this.current.set({
      ...(this.allowed.has('administration.read') && {
        access: {
          load: signal => self.request(token, 'access', signal),
          inspect: (userId, permission, signal) => self.request(token, 'inspect', signal, { userId, permission }),
          ...(this.allowed.has('administration.manage') && {
            apply: (change, signal) => self.request(token, 'access', signal, change),
          }),
        },
      }),
      ...(this.allowed.has('administration.audit') && { audit: signal => self.request(token, 'audit', signal) }),
      ...(this.allowed.has('logging.read') && {
        logs: (query: AdminLogQuery, signal: AbortSignal) => self.request(token, 'logs', signal, undefined, query),
      }),
    });
  }

  disconnect(): void {
    ++this.attempt;
    this.token = '';
    this.allowed.clear();
    this.current.set(null);
  }

  async capture(message: string): Promise<void> {
    if (this.token && this.allowed.has('logging.write')) await this.request(this.token, 'event', AbortSignal.timeout(5000), { message });
  }

  private async request<T>(
    token: string, action: string, signal: AbortSignal, body?: object, filters?: AdminLogQuery,
  ): Promise<T> {
    const query = new URLSearchParams({ action });
    for (const [key, value] of Object.entries(filters ?? {})) {
      if (value) query.set(key, value);
    }
    const headers: Record<string, string> = { Authorization: 'Bearer ' + token };
    if (body) headers['Content-Type'] = 'application/json';
    const response = await fetch('/api/workbranch-admin?' + query, {
      method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined, signal,
      // Vercel's protected preview routes need the hosting session cookie.
      cache: 'no-store', redirect: 'error', credentials: 'same-origin',
    });
    if (response.status === 401 && token === this.token && !signal.aborted) this.disconnect();
    if (response.status === 503) throw new Error('Administration is unavailable in this environment.');
    if (response.status === 401) throw new Error('Enter a valid, active Workbranch access key.');
    if (!response.ok) throw new Error('The administration request could not be completed.');
    return response.status === 204 ? undefined as T : response.json() as Promise<T>;
  }
}
