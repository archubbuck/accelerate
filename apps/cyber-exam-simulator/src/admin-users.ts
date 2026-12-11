import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { loadSimulatorCatalog, simulatorRequest } from './simulator-api';

interface UserEntry {
  id: string;
  name: string | null;
  email: string | null;
  status: 'active' | 'invited' | 'expired';
  expiresAt: string | null;
}
interface DirectoryPage { items: UserEntry[]; before: string | null }
interface Invitation { email: string; token: string; expiresAt: string }

@Component({
  standalone: true,
  imports: [DatePipe, RouterLink],
  templateUrl: './admin-users.html',
  styleUrl: './admin-users.css'
})
export class AdminUsers {
  private readonly params = toSignal(inject(ActivatedRoute).paramMap, { requireSync: true });
  readonly tenant = computed(() => this.params().get('tenant') ?? '');
  readonly phase = signal<'checking' | 'signed-out' | 'forbidden' | 'ready' | 'unavailable'>('checking');
  readonly canInvite = signal(false);
  readonly term = signal('');
  readonly page = signal<DirectoryPage | null>(null);
  readonly loading = signal(false);
  readonly loadError = signal('');
  readonly saving = signal(false);
  readonly inviteError = signal('');
  readonly invitation = signal<Invitation | null>(null);
  readonly copyNotice = signal('');
  readonly inviteLink = computed(() => {
    const invite = this.invitation();
    return invite ? `${location.origin}/t/${encodeURIComponent(this.tenant())}/accept-invitation#${invite.token}` : '';
  });
  readonly labels = { active: 'Active', invited: 'Invited', expired: 'Expired' };
  private readonly refresh = signal(0);

  constructor() {
    effect(onCleanup => {
      const tenant = this.tenant();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void this.checkAccess(tenant, controller.signal);
    });
    effect(onCleanup => {
      if (this.phase() !== 'ready') return;
      const tenant = this.tenant();
      const term = this.term();
      this.refresh();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      this.page.set(null);
      void this.load(tenant, term, controller.signal);
    });
  }

  private async checkAccess(tenant: string, signal: AbortSignal) {
    this.phase.set('checking');
    this.invitation.set(null);
    this.copyNotice.set('');
    this.inviteError.set('');
    this.term.set('');
    try {
      await loadSimulatorCatalog(tenant, signal);
      const session = await simulatorRequest<{ signedIn: boolean; permissions: string[] }>(tenant, 'support-staff-session', { signal });
      if (signal.aborted) return;
      this.canInvite.set(session.permissions.includes('admin.users.invite'));
      this.phase.set(!session.signedIn ? 'signed-out' : session.permissions.includes('admin.users.read') ? 'ready' : 'forbidden');
    } catch {
      if (!signal.aborted) this.phase.set('unavailable');
    }
  }

  search(event: Event) {
    event.preventDefault();
    if (event.currentTarget instanceof HTMLFormElement) {
      this.term.set(String(new FormData(event.currentTarget).get('search') ?? '').trim());
    }
  }

  reload() { this.refresh.update(value => value + 1); }

  more() {
    const current = this.page();
    if (!this.loading() && current?.before) void this.load(this.tenant(), this.term(), undefined, current);
  }

  private async load(tenant: string, term: string, signal?: AbortSignal, current?: DirectoryPage) {
    this.loading.set(true);
    this.loadError.set('');
    const query: Record<string, string> = term ? { search: term } : {};
    if (current?.before) query['before'] = current.before;
    const active = () => !signal?.aborted && tenant === this.tenant() && term === this.term()
      && (!current || this.page() === current);
    try {
      const next = await simulatorRequest<DirectoryPage>(tenant, 'admin-users', { query, signal });
      if (active()) this.page.set({ ...next, items: current ? [...current.items, ...next.items] : next.items });
    } catch (error) {
      if (active()) this.loadError.set(error instanceof Error ? error.message : 'Could not load users.');
    } finally {
      if (!signal?.aborted && tenant === this.tenant() && term === this.term()) this.loading.set(false);
    }
  }

  async invite(event: Event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!(form instanceof HTMLFormElement) || this.saving()) return;
    const tenant = this.tenant();
    const fields = new FormData(form);
    this.saving.set(true);
    this.invitation.set(null);
    this.copyNotice.set('');
    this.inviteError.set('');
    try {
      const invitation = await simulatorRequest<Invitation>(tenant, 'admin-users', {
        body: { name: fields.get('name'), email: fields.get('email') }
      });
      if (tenant !== this.tenant()) return;
      this.invitation.set(invitation);
      form.reset();
      this.reload();
    } catch (error) {
      if (tenant === this.tenant()) this.inviteError.set(error instanceof Error ? error.message : 'Could not create the invitation.');
    } finally {
      this.saving.set(false);
    }
  }

  async copy() {
    const link = this.inviteLink();
    try {
      await navigator.clipboard.writeText(link);
      if (this.inviteLink() === link) this.copyNotice.set('Invitation link copied.');
    } catch {
      if (this.inviteLink() === link) this.copyNotice.set('Select the link field to copy it manually.');
    }
  }
}
