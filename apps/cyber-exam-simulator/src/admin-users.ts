import { DatePipe, KeyValuePipe } from '@angular/common';
import { Component, computed, effect, ElementRef, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { loadSimulatorCatalog, simulatorRequest } from './simulator-api';
import type { ProductionCatalog } from './production-auth';

interface UserEntry {
  id: string;
  name: string | null;
  email: string | null;
  status: string;
  role: 'learner' | 'support' | 'administrator';
  membership: 'default' | 'trial' | 'basic' | null;
  accessThrough: string | null;
  joinedAt: string | null;
  lastSignInAt: string | null;
  enrolled: boolean;
  manageable: boolean;
  expiresAt: string | null;
}
interface DirectoryPage { items: UserEntry[]; before: string | null }
interface Invitation { email: string; token: string; expiresAt: string }
interface AuditEvent {
  actor: string;
  operation: string;
  createdAt: string;
  changes: Record<string, { before: unknown; after: unknown }>;
}
interface UserDetail {
  user: UserEntry;
  access: { state: string; membership: string; accessThrough: string | null; restrictions: Record<string, string[]>; revision: number; name: string | null };
  certifications: { id: string; name: string; exam: boolean; study: boolean }[];
  paidThrough: string | null;
  tenantPaidThrough: string | null;
  audit: AuditEvent[];
}

@Component({
  standalone: true,
  imports: [DatePipe, KeyValuePipe, RouterLink],
  templateUrl: './admin-users.html',
  styleUrl: './admin-users.css'
})
export class AdminUsers {
  private readonly params = toSignal(inject(ActivatedRoute).paramMap, { requireSync: true });
  private readonly profile = viewChild<ElementRef<HTMLDialogElement>>('profile');
  private profileRequest?: AbortController;
  readonly tenant = computed(() => this.params().get('tenant') ?? '');
  readonly phase = signal<'checking' | 'signed-out' | 'forbidden' | 'ready' | 'unavailable'>('checking');
  readonly canInvite = signal(false);
  readonly canManage = signal(false);
  readonly hasBasic = signal(false);
  readonly term = signal('');
  readonly status = signal('all');
  readonly page = signal<DirectoryPage | null>(null);
  readonly loading = signal(false);
  readonly loadError = signal('');
  readonly saving = signal(false);
  readonly inviteError = signal('');
  readonly invitation = signal<Invitation | null>(null);
  readonly copyNotice = signal('');
  readonly selected = signal<UserEntry | null>(null);
  readonly detail = signal<UserDetail | null>(null);
  readonly audit = signal<AuditEvent[]>([]);
  readonly detailLoading = signal(false);
  readonly detailSaving = signal(false);
  readonly detailError = signal('');
  readonly selectedState = signal('active');
  readonly notice = signal('');
  readonly inviteLink = computed(() => {
    const invite = this.invitation();
    return invite ? `${location.origin}/t/${encodeURIComponent(this.tenant())}/accept-invitation#${invite.token}` : '';
  });
  readonly labels: Record<string, string> = {
    active: 'Active', suspended: 'Suspended', removed: 'Removed', invited: 'Invited', expired: 'Invite expired',
    cancelled: 'Invite cancelled', 'access-expired': 'Access expired', revoked: 'Revoked', locked: 'Identity locked'
  };
  readonly filters = Object.entries(this.labels);
  readonly roleLabels = { learner: 'Learner', support: 'Support', administrator: 'Administrator' };
  readonly membershipLabels = { default: 'Tenant default', trial: 'Trial', basic: 'Basic + Trial' };
  readonly auditLabels: Record<string, string> = {
    'access-updated': 'Access updated', 'invitation-created': 'Invitation created', 'invitation-cancelled': 'Invitation cancelled',
    'invitation-reissued': 'Invitation reissued', 'invitation-accepted': 'Invitation accepted',
    'role-changed': 'Staff role changed', 'license-assigned': 'Tenant license assigned', 'license-released': 'Tenant license released'
  };
  readonly changeLabels: Record<string, string> = {
    role: 'Staff role', name: 'Display name', state: 'Status', membership: 'Membership', accessThrough: 'Access through', restrictions: 'Certification restrictions'
  };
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
      const status = this.status();
      this.refresh();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      this.page.set(null);
      void this.load(tenant, term, status, controller.signal);
    });
  }

  private async checkAccess(tenant: string, signal: AbortSignal) {
    this.phase.set('checking');
    this.invitation.set(null);
    this.copyNotice.set('');
    this.inviteError.set('');
    this.term.set('');
    this.status.set('all');
    this.profileRequest?.abort();
    this.profile()?.nativeElement.close();
    try {
      const catalog = await loadSimulatorCatalog<ProductionCatalog & { grants: string[] }>(tenant, signal);
      const session = await simulatorRequest<{ signedIn: boolean; permissions: string[] }>(tenant, 'support-staff-session', { signal });
      if (signal.aborted) return;
      this.canInvite.set(session.permissions.includes('admin.users.invite'));
      this.canManage.set(session.permissions.includes('admin.users.manage'));
      this.hasBasic.set(catalog.grants.includes('Basic'));
      this.phase.set(!session.signedIn ? 'signed-out' : session.permissions.includes('admin.users.read') ? 'ready' : 'forbidden');
    } catch {
      if (!signal.aborted) this.phase.set('unavailable');
    }
  }

  search(event: Event) {
    event.preventDefault();
    if (event.currentTarget instanceof HTMLFormElement) {
      const fields = new FormData(event.currentTarget);
      this.term.set(String(fields.get('search') ?? '').trim());
      this.status.set(String(fields.get('status') ?? 'all'));
      this.reload();
    }
  }

  reload() { this.refresh.update(value => value + 1); }

  more() {
    const current = this.page();
    if (!this.loading() && current?.before) void this.load(this.tenant(), this.term(), this.status(), undefined, current);
  }

  private async load(tenant: string, term: string, status: string, signal?: AbortSignal, current?: DirectoryPage) {
    this.loading.set(true);
    this.loadError.set('');
    const query: Record<string, string> = { status, ...(term && { search: term }) };
    if (current?.before) query['before'] = current.before;
    const active = () => !signal?.aborted && tenant === this.tenant() && term === this.term() && status === this.status()
      && (!current || this.page() === current);
    try {
      const next = await simulatorRequest<DirectoryPage>(tenant, 'admin-users', { query, signal });
      if (active()) this.page.set({ ...next, items: current ? [...current.items, ...next.items] : next.items });
    } catch (error) {
      if (active()) this.loadError.set(error instanceof Error ? error.message : 'Could not load users.');
    } finally {
      if (!signal?.aborted && tenant === this.tenant() && term === this.term() && status === this.status()) this.loading.set(false);
    }
  }

  async invite(event: Event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!(form instanceof HTMLFormElement) || this.saving()) return;
    const fields = new FormData(form);
    if (await this.createInvitation(fields.get('name'), fields.get('email'))) form.reset();
  }

  private async createInvitation(name: FormDataEntryValue | null, email: FormDataEntryValue | null) {
    const tenant = this.tenant();
    this.saving.set(true);
    this.invitation.set(null);
    this.copyNotice.set('');
    this.inviteError.set('');
    try {
      const invitation = await simulatorRequest<Invitation>(tenant, 'admin-users', {
        body: { name, email }
      });
      if (tenant !== this.tenant()) return;
      this.invitation.set(invitation);
      this.reload();
      return true;
    } catch (error) {
      if (tenant === this.tenant()) this.inviteError.set(error instanceof Error ? error.message : 'Could not create the invitation.');
    } finally {
      this.saving.set(false);
    }
  }

  isInvitation(user: UserEntry) { return ['invited', 'expired', 'cancelled'].includes(user.status); }

  async openProfile(user: UserEntry) {
    this.profileRequest?.abort();
    const controller = new AbortController();
    this.profileRequest = controller;
    this.selected.set(user);
    this.detail.set(null);
    this.audit.set([]);
    this.detailError.set('');
    this.detailLoading.set(true);
    const dialog = this.profile()?.nativeElement;
    if (dialog && !dialog.open) dialog.showModal();
    try {
      if (this.isInvitation(user)) {
        const result = await simulatorRequest<{ audit: AuditEvent[] }>(this.tenant(), 'admin-users',
          { id: user.id, query: { audit: 'invitation' }, signal: controller.signal });
        if (!controller.signal.aborted) this.audit.set(result.audit);
      } else {
        const detail = await simulatorRequest<UserDetail>(this.tenant(), 'admin-users', { id: user.id, signal: controller.signal });
        if (!controller.signal.aborted) {
          this.detail.set(detail);
          this.selected.set(detail.user);
          this.audit.set(detail.audit);
          this.selectedState.set(detail.access.state);
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) this.detailError.set(error instanceof Error ? error.message : 'Could not load this user.');
    } finally {
      if (!controller.signal.aborted) this.detailLoading.set(false);
    }
  }

  closeProfile() {
    this.profileRequest?.abort();
    this.profile()?.nativeElement.close();
  }

  saveAccess(event: Event, detail: UserDetail) {
    event.preventDefault();
    if (!(event.currentTarget instanceof HTMLFormElement)) return;
    const fields = new FormData(event.currentTarget);
    const restrictions = Object.fromEntries(detail.certifications.map(track => [track.id, fields.getAll(track.id)]));
    void this.changeUser({
      operation: 'update', id: detail.user.id, revision: detail.access.revision,
      name: fields.get('name'), state: fields.get('state'), membership: fields.get('membership'),
      accessThrough: fields.get('accessThrough') || null, restrictions, confirmRemoval: fields.has('confirmRemoval')
    }, 'User access saved.');
  }

  cancelInvitation(user: UserEntry) {
    void this.changeUser({ operation: 'cancel-invitation', id: user.id }, 'Invitation cancelled.');
  }

  async renewInvitation(user: UserEntry) {
    if (this.saving()) return;
    if (await this.createInvitation(user.name, user.email)) this.closeProfile();
    else this.detailError.set(this.inviteError());
  }

  private async changeUser(body: object, message: string) {
    if (this.detailSaving()) return;
    const tenant = this.tenant();
    this.detailSaving.set(true);
    this.detailError.set('');
    try {
      await simulatorRequest(tenant, 'admin-users', { body });
      if (tenant !== this.tenant()) return;
      this.closeProfile();
      this.notice.set(message);
      this.reload();
    } catch (error) {
      if (tenant === this.tenant()) this.detailError.set(error instanceof Error ? error.message : 'Could not save this change.');
    } finally {
      this.detailSaving.set(false);
    }
  }

  auditValue(value: unknown, detail: UserDetail | null): string {
    if (value == null) return 'None';
    if (typeof value === 'string') return this.labels[value] ?? this.membershipLabels[value as keyof typeof this.membershipLabels] ?? value;
    if (typeof value !== 'object') return String(value);
    const selected = Object.entries(value);
    return selected.length ? selected.map(([id, modes]) => {
      const name = detail?.certifications.find(track => track.id === id)?.name ?? id;
      return `${name} (${modes.join(', ')})`;
    }).join('; ') : 'None';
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
