import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, effect, inject, signal, type WritableSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { supportPriorities, supportStatuses } from '../shared/support-options.mjs';
import { feedbackTypes } from './feedback-dialog';
import type { ProductionCatalog } from './production-auth';
import { loadSimulatorCatalog, simulatorRequest } from './simulator-api';
import type { TicketSummary } from './support-model';

interface DashboardSummary {
  enrollments: number;
  submittedExams: number;
  openTickets: number;
}

interface FeedbackSummary {
  id: string;
  type: string;
  excerpt: string;
  reviewedAt: string | null;
  createdAt: string;
}

type Queue<T> = { state: 'loading' | 'error' } | { state: 'ready'; items: T[] };

type Dashboard =
  | { state: 'loading' | 'signed-out' | 'forbidden' }
  | { state: 'error'; message: string }
  | { state: 'ready'; summary: DashboardSummary };

@Component({
  standalone: true,
  imports: [DatePipe, DecimalPipe, RouterLink],
  templateUrl: './admin-workspace.html',
  styleUrl: './admin-workspace.css'
})
export class AdminWorkspace {
  private readonly params = toSignal(inject(ActivatedRoute).paramMap, { requireSync: true });
  private readonly refresh = signal(0);
  readonly tenant = computed(() => this.params().get('tenant') ?? '');
  readonly catalog = signal<ProductionCatalog | null>(null);
  readonly dashboard = signal<Dashboard>({ state: 'loading' });
  readonly support = signal<Queue<TicketSummary> | null>(null);
  readonly feedback = signal<Queue<FeedbackSummary> | null>(null);
  readonly priorities = supportPriorities;
  readonly statuses = supportStatuses;

  constructor() {
    effect(onCleanup => {
      const tenant = this.tenant();
      this.refresh();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void this.load(tenant, controller.signal);
    });
  }

  reload() {
    this.refresh.update(value => value + 1);
  }

  feedbackType(type: string) {
    return feedbackTypes[type as keyof typeof feedbackTypes] ?? type;
  }

  private async load(tenant: string, signal: AbortSignal) {
    this.dashboard.set({ state: 'loading' });
    this.catalog.set(null);
    this.support.set(null);
    this.feedback.set(null);
    try {
      const catalog = await loadSimulatorCatalog(tenant, signal);
      if (signal.aborted) return;
      this.catalog.set(catalog);
      const session = await simulatorRequest<{ signedIn: boolean; permissions: string[] }>(tenant, 'support-staff-session', { signal });
      if (signal.aborted) return;
      if (!session.signedIn) {
        this.dashboard.set({ state: 'signed-out' });
        return;
      }
      if (!session.permissions.includes('admin.dashboard.read')) {
        this.dashboard.set({ state: 'forbidden' });
        return;
      }
      const summary = await simulatorRequest<DashboardSummary>(tenant, 'admin-summary', { signal });
      if (signal.aborted) return;
      if (session.permissions.includes('support.read')) {
        void this.loadQueue(tenant, 'support-queue', this.support, signal);
      }
      if (session.permissions.includes('feedback.review')) {
        void this.loadQueue(tenant, 'feedback-queue', this.feedback, signal, { review: 'all' });
      }
      this.dashboard.set({ state: 'ready', summary });
    } catch (error) {
      if (!signal.aborted) {
        this.dashboard.set({ state: 'error', message: error instanceof Error ? error.message : 'Could not load the dashboard.' });
      }
    }
  }

  private async loadQueue<T>(tenant: string, action: string, queue: WritableSignal<Queue<T> | null>,
    signal: AbortSignal, query?: Record<string, string>) {
    queue.set({ state: 'loading' });
    try {
      const page = await simulatorRequest<{ items: T[] }>(tenant, action, { signal, query });
      if (!signal.aborted) queue.set({ state: 'ready', items: page.items.slice(0, 5) });
    } catch {
      if (!signal.aborted) queue.set({ state: 'error' });
    }
  }
}
