import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, signal, ElementRef, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { loadSimulatorCatalog, simulatorRequest } from './simulator-api';

type Role = 'administrator' | 'support' | 'learner';
interface User { id: string; name: string | null; email: string | null; role: Role; status: string; enrolled: boolean }
interface RoleDefinition { id: Role; name: string; permissions: string[] }
interface Audit { id: string; actor: string; target: string; createdAt: string; changes: { role: { before: Role; after: Role }; reason: string } }
interface Page { items: User[]; before: string | null; catalog: RoleDefinition[]; audit: Audit[] }

@Component({ standalone: true, imports: [DatePipe, RouterLink], templateUrl: './admin-roles.html', styleUrl: './admin-roles.css' })
export class AdminRoles {
  private readonly params = toSignal(inject(ActivatedRoute).paramMap, { requireSync: true });
  readonly tenant = computed(() => this.params().get('tenant') ?? '');
  readonly page = signal<Page | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly mutationError = signal('');
  readonly notice = signal('');
  readonly searchTerm = signal('');
  readonly selected = signal<User | null>(null);
  readonly role = signal<Role>('support');
  readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('changeDialog');
  readonly labels: Record<Role, string> = { administrator: 'Tenant administrator', support: 'Support staff', learner: 'No staff role' };
  readonly permissionLabels: Record<string, string> = {
    'admin.dashboard.read': 'View insights', 'admin.users.read': 'View users', 'admin.users.invite': 'Invite learners',
    'admin.users.manage': 'Manage users and licenses', 'admin.certifications.read': 'View certifications and access', 'admin.certifications.manage': 'Manage certifications',
    'admin.roles.manage': 'Manage tenant roles', 'support.read': 'View support tickets', 'support.update': 'Update support tickets', 'feedback.review': 'Review feedback'
  };
  constructor() {
    effect(onCleanup => {
      const tenant = this.tenant();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      this.page.set(null); this.searchTerm.set(''); this.notice.set(''); this.selected.set(null);
      void this.load(tenant, '', undefined, controller.signal);
    });
  }
  async load(tenant: string, search: string, before?: string, signal?: AbortSignal) {
    this.loading.set(true); this.error.set('');
    try {
      await loadSimulatorCatalog(tenant, signal);
      const result = await simulatorRequest<Page>(tenant, 'admin-roles', { query: { search, ...(before ? { before } : {}) }, signal });
      if (tenant !== this.tenant() || signal?.aborted || search !== this.searchTerm()) return;
      this.page.set({ ...result, items: [...(before ? this.page()?.items ?? [] : []), ...result.items] });
    } catch (e) {
      if (tenant === this.tenant() && !signal?.aborted) this.error.set(e instanceof Error ? e.message : 'Could not load roles.');
    } finally { if (tenant === this.tenant() && !signal?.aborted) this.loading.set(false); }
  }
  search(event: Event) {
    event.preventDefault();
    if (this.loading() || this.saving() || !(event.currentTarget instanceof HTMLFormElement)) return;
    this.searchTerm.set(String(new FormData(event.currentTarget).get('search') ?? '').trim());
    this.page.set(null); void this.load(this.tenant(), this.searchTerm());
  }
  more() { const before = this.page()?.before; if (before && !this.loading()) void this.load(this.tenant(), this.searchTerm(), before); }
  reload() { if (!this.loading()) void this.load(this.tenant(), this.searchTerm()); }
  open(user: User) {
    this.selected.set(user); this.role.set(user.status !== 'active' ? 'learner' : user.role === 'learner' ? 'support' : user.role); this.mutationError.set('');
    this.dialog()?.nativeElement.showModal();
  }
  close() { if (!this.saving()) this.dialog()?.nativeElement.close(); }
  async save(event: Event) {
    event.preventDefault();
    const user = this.selected(), tenant = this.tenant();
    if (!user || this.saving() || this.role() === user.role || !(event.currentTarget instanceof HTMLFormElement)) return;
    const reason = String(new FormData(event.currentTarget).get('reason') ?? '');
    this.saving.set(true); this.mutationError.set(''); this.notice.set('');
    try {
      await simulatorRequest(tenant, 'admin-roles', { body: { id: user.id, role: this.role(), expectedRole: user.role, reason } });
      if (tenant !== this.tenant()) return;
      this.dialog()?.nativeElement.close(); this.selected.set(null); this.notice.set('Role updated. The change has been recorded.');
      await this.load(tenant, this.searchTerm());
    } catch (e) { if (tenant === this.tenant()) this.mutationError.set(e instanceof Error ? e.message : 'Could not update role.'); }
    finally { this.saving.set(false); }
  }
}
