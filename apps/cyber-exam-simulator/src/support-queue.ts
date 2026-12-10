import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { supportActivity, supportCategories, supportPriorities, supportStatuses } from '../shared/support-options.mjs';
import { loadSimulatorCatalog, simulatorRequest } from './simulator-api';
import type { ProductionCatalog } from './production-auth';
import { ProductionSignIn } from './production-sign-in';
import type { Ticket, TicketSummary } from './support-model';
import { SupportTicketDetail } from './support-ticket-detail';

const queueFilters = [
  { field: 'status', label: 'Status', values: supportStatuses },
  { field: 'category', label: 'Category', values: supportCategories },
  { field: 'priority', label: 'Priority', values: supportPriorities },
  { field: 'activity', label: 'Updated', values: supportActivity },
  { field: 'assignment', label: 'Assignment', values: { mine: 'Assigned to me', unassigned: 'Unassigned' } }
] as const;
type QueueField = typeof queueFilters[number]['field'];
interface StaffAccount { id: string; name: string }
interface Assignment { assignee: string | null; assignedAt: string | null }
interface StaffTicket extends Ticket, Assignment { roster: StaffAccount[] }
interface QueuePage {
  items: (TicketSummary & { assignee: string | null })[];
  before: string | null;
  roster: StaffAccount[];
}
interface StaffSession { signedIn: boolean; permissions: string[]; identitySignedIn?: boolean }
interface TenantCatalog extends ProductionCatalog { name: string; tracks: { id: string; name: string }[] }

@Component({
  standalone: true,
  imports: [DatePipe, RouterLink, SupportTicketDetail, ProductionSignIn],
  templateUrl: './support-queue.html',
  styleUrl: './support-queue.css'
})
export class SupportQueue {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly params = toSignal(this.route.paramMap, { requireSync: true });
  private readonly queryParams = toSignal(this.route.queryParamMap, { requireSync: true });

  readonly tenant = computed(() => this.params().get('tenant') ?? '');
  readonly ticketId = computed(() => this.params().get('ticketId'));
  readonly filters = queueFilters.map(filter => ({ ...filter, choices: Object.entries(filter.values) }));
  readonly activeFilters = computed(() => Object.fromEntries(this.filters.flatMap(({ field }) => {
    const value = this.queryParams().get(field);
    return value ? [[field, value]] : [];
  })));
  readonly categories = supportCategories;
  readonly priorities = supportPriorities;
  readonly statuses = supportStatuses;
  readonly catalog = signal<TenantCatalog | null>(null);
  readonly signedIn = signal<boolean | null>(null);
  readonly canViewAdmin = signal(false);
  readonly canReviewFeedback = signal(false);
  readonly assigning = signal(false);
  readonly assignmentError = signal('');
  readonly assignmentNotice = signal('');
  private pendingAssignment?: { id: string; assignee: string | null; submissionKey: string };
  readonly sessionError = signal('');
  readonly sessionBusy = signal(false);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly loadMoreError = signal('');
  readonly loadingMore = signal(false);
  readonly retryingMail = signal(false);
  readonly mailNotice = signal('');
  readonly queue = signal<QueuePage | null>(null);
  readonly ticket = signal<StaffTicket | null>(null);
  private readonly refresh = signal(0);

  constructor() {
    effect(onCleanup => {
      const tenant = this.tenant();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void this.loadSession(tenant, controller.signal);
    });
    effect(onCleanup => {
      if (!this.signedIn()) return;
      const tenant = this.tenant();
      const id = this.ticketId();
      const filters = this.activeFilters();
      this.refresh();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void this.load(tenant, id, filters, controller.signal);
    });
  }

  private async loadSession(tenant: string, signal: AbortSignal) {
    this.signedIn.set(null);
    this.catalog.set(null);
    this.canViewAdmin.set(false);
    this.canReviewFeedback.set(false);
    this.sessionError.set('');
    try {
      const catalog = await loadSimulatorCatalog<TenantCatalog>(tenant, signal);
      const session = await simulatorRequest<StaffSession>(tenant, 'support-staff-session', { signal });
      if (signal.aborted) return;
      this.catalog.set({ ...catalog, identitySignedIn: session.identitySignedIn });
      this.canViewAdmin.set(session.permissions.includes('admin.dashboard.read'));
      this.canReviewFeedback.set(session.permissions.includes('feedback.review'));
      this.signedIn.set(session.signedIn);
    } catch (error) {
      if (!signal.aborted) this.sessionError.set(this.message(error, 'Could not check staff access.'));
    }
  }

  async changeSession(event?: Event) {
    event?.preventDefault();
    if (this.sessionBusy()) return;
    const form = event?.currentTarget;
    const body = form instanceof HTMLFormElement
      ? { token: String(new FormData(form).get('token') ?? '').trim() }
      : { signOut: true };
    const tenant = this.tenant();
    this.sessionBusy.set(true);
    this.sessionError.set('');
    try {
      const session = await simulatorRequest<StaffSession>(tenant, 'support-staff-session', { body });
      if (tenant !== this.tenant()) return;
      if (form instanceof HTMLFormElement) form.reset();
      this.queue.set(null);
      this.ticket.set(null);
      this.canViewAdmin.set(session.permissions.includes('admin.dashboard.read'));
      this.canReviewFeedback.set(session.permissions.includes('feedback.review'));
      this.signedIn.set(session.signedIn);
      if (session.signedIn && this.queryParams().get('workspace') === 'feedback') {
        await this.router.navigate(['/t', tenant, 'feedback-queue']);
      }
    } catch (error) {
      this.sessionError.set(this.message(error, 'Could not update staff access.'));
    } finally {
      this.sessionBusy.set(false);
    }
  }

  changeFilter(field: QueueField, event: Event) {
    if (!(event.target instanceof HTMLSelectElement)) return;
    void this.router.navigate([], {
      relativeTo: this.route, queryParams: { [field]: event.target.value || null },
      queryParamsHandling: 'merge', replaceUrl: true
    });
  }

  reload() {
    this.refresh.update(value => value + 1);
  }

  async retryMail() {
    if (this.retryingMail()) return;
    this.retryingMail.set(true);
    this.mailNotice.set('');
    try {
      const { status } = await simulatorRequest<{ status: string }>(this.tenant(), 'support-mail-retry', { body: {} });
      this.mailNotice.set(status === 'pending' ? 'Delivery is still pending.'
        : status === 'none' ? 'No notifications are ready to retry.'
        : status === 'captured' ? 'Notification captured.' : 'Notification accepted for delivery.');
    } catch {
      this.mailNotice.set('Could not retry notifications. Try again.');
    } finally {
      this.retryingMail.set(false);
    }
  }

  private async load(tenant: string, id: string | null, query: Record<string, string>, signal: AbortSignal) {
    this.loading.set(true);
    this.error.set('');
    this.loadMoreError.set('');
    this.assignmentError.set('');
    this.assignmentNotice.set('');
    this.pendingAssignment = undefined;
    this.queue.set(null);
    this.ticket.set(null);
    try {
      if (id) {
        const ticket = await simulatorRequest<StaffTicket>(tenant, 'support-staff-ticket', { id, signal });
        if (!signal.aborted) this.ticket.set(ticket);
      } else {
        const queue = await simulatorRequest<QueuePage>(tenant, 'support-queue', { query, signal });
        if (!signal.aborted) this.queue.set(queue);
      }
    } catch (error) {
      if (!signal.aborted) this.error.set(this.message(error, 'Could not load the support queue.'));
    } finally {
      if (!signal.aborted) this.loading.set(false);
    }
  }

  async loadMore() {
    const current = this.queue();
    if (!current?.before || this.loadingMore()) return;
    this.loadingMore.set(true);
    this.loadMoreError.set('');
    try {
      const page = await simulatorRequest<QueuePage>(this.tenant(), 'support-queue', {
        query: { ...this.activeFilters(), before: current.before }
      });
      if (this.queue() !== current) return;
      const existing = new Set(current.items.map(item => item.id));
      this.queue.set({ roster: page.roster, items: [...current.items, ...page.items.filter(item => !existing.has(item.id))], before: page.before });
    } catch (error) {
      if (this.queue() === current) this.loadMoreError.set(this.message(error, 'Could not load more tickets.'));
    } finally {
      this.loadingMore.set(false);
    }
  }

  assigneeName(roster: StaffAccount[], assignee: string | null) {
    return assignee ? roster.find(account => account.id === assignee)?.name ?? 'Former staff member' : 'Unassigned';
  }

  updateTicket(updated: Ticket) {
    const current = this.ticket();
    if (current?.id === updated.id) this.ticket.set({ ...current, ...updated });
  }

  async assign(event: Event) {
    event.preventDefault();
    const form = event.currentTarget;
    const ticket = this.ticket();
    if (!(form instanceof HTMLFormElement) || !ticket || this.assigning()) return;
    const assignee = String(new FormData(form).get('assignee') ?? '') || null;
    if (assignee === ticket.assignee) return;
    const tenant = this.tenant();
    this.assigning.set(true);
    this.assignmentError.set('');
    this.assignmentNotice.set('');
    if (this.pendingAssignment?.id !== ticket.id || this.pendingAssignment.assignee !== assignee) {
      this.pendingAssignment = { id: ticket.id, assignee, submissionKey: crypto.randomUUID() };
    }
    try {
      const assignment = await simulatorRequest<Assignment>(tenant, 'support-assignment', { body: this.pendingAssignment });
      const current = this.ticket();
      if (this.tenant() === tenant && current?.id === ticket.id) {
        this.ticket.set({ ...current, ...assignment });
        this.assignmentNotice.set('Assignment saved.');
        this.pendingAssignment = undefined;
      }
    } catch (error) {
      if (this.tenant() === tenant && this.ticket()?.id === ticket.id) {
        this.assignmentError.set(this.message(error, 'Could not save the assignment.'));
      }
    } finally {
      this.assigning.set(false);
    }
  }

  private message(error: unknown, fallback: string) {
    return error instanceof Error ? error.message : fallback;
  }
}
