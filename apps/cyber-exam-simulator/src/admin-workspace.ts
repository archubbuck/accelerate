import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { simulatorRequest } from './simulator-api';

interface DashboardSummary {
  enrollments: number;
  submittedExams: number;
  openTickets: number;
  refreshedAt: string;
}

type Dashboard =
  | { state: 'loading' }
  | { state: 'signed-out' | 'forbidden' }
  | { state: 'error'; message: string }
  | { state: 'ready'; tenant: string; name: string; permissions: string[]; summary: DashboardSummary };

@Component({
  standalone: true,
  imports: [DatePipe, DecimalPipe, NgTemplateOutlet, RouterLink],
  templateUrl: './admin-workspace.html',
  styleUrl: './admin-workspace.css'
})
export class AdminWorkspace {
  private readonly params = toSignal(inject(ActivatedRoute).paramMap, { requireSync: true });
  private readonly refresh = signal(0);
  readonly tenant = computed(() => this.params().get('tenant') ?? '');
  readonly refreshing = signal(false);
  readonly dashboard = signal<Dashboard>({ state: 'loading' });
  readonly supportTools = computed(() => {
    const dashboard = this.dashboard();
    if (dashboard.state !== 'ready') return [];
    const tools = [
      { permission: 'admin.certifications.read', label: 'Certification access roster', description: 'See learner access to timed exams and study.', route: ['admin', 'certification-access'] },
      { permission: 'admin.users.read', label: 'User directory', description: 'Find learners and create invitations.', route: ['admin', 'users'] },
      { permission: 'support.read', label: 'Support queue', description: 'Review and assign learner tickets.', route: ['support-queue'] },
      { permission: 'feedback.review', label: 'Feedback review', description: 'Review learner feedback and its linked context.', route: ['feedback-queue'] }
    ];
    return tools.filter(tool => dashboard.permissions.includes(tool.permission))
      .map(tool => ({ ...tool, path: ['/t', this.tenant(), ...tool.route] }));
  });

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
    if (!this.refreshing()) this.refresh.update(value => value + 1);
  }

  private async load(tenant: string, signal: AbortSignal) {
    const current = untracked(this.dashboard);
    if (current.state === 'ready' && current.tenant === tenant) {
      this.refreshing.set(true);
    } else {
      this.refreshing.set(false);
      this.dashboard.set({ state: 'loading' });
    }
    try {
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
      const [catalog, summary] = await Promise.all([
        simulatorRequest<{ name: string }>(tenant, 'catalog', { signal }),
        simulatorRequest<DashboardSummary>(tenant, 'admin-summary', { signal })
      ]);
      if (!signal.aborted) this.dashboard.set({ state: 'ready', tenant, name: catalog.name, permissions: session.permissions, summary });
    } catch (error) {
      if (!signal.aborted) {
        this.dashboard.set({ state: 'error', message: error instanceof Error ? error.message : 'Could not load the dashboard.' });
      }
    } finally {
      if (!signal.aborted) this.refreshing.set(false);
    }
  }
}
