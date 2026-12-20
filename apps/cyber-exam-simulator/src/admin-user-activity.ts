import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { loadSimulatorCatalog, simulatorRequest } from './simulator-api';
import { activityTables, type ActivityFilter, type ActivityReport, type ActivityTab } from './user-activity-tables';
import { downloadActivity } from './user-activity-export';

const emptyFilter: ActivityFilter = { from: '', to: '', track: '', membership: '', activity: '', status: '', login: '' };

@Component({
  standalone: true,
  imports: [RouterLink],
  templateUrl: './admin-user-activity.html',
  styleUrl: './admin-user-activity.css'
})
export class AdminUserActivity {
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.paramMap, { requireSync: true });
  readonly tenant = computed(() => this.params().get('tenant') ?? '');
  readonly userId = computed(() => this.params().get('userId') ?? '');
  readonly filter = signal(emptyFilter);
  private readonly loaded = signal<{ tenant: string; id: string; report: ActivityReport } | null>(null);
  readonly report = computed(() => {
    const loaded = this.loaded();
    return loaded?.tenant === this.tenant() && loaded.id === this.userId() ? loaded.report : null;
  });
  readonly tabs = ['Summary', 'Exam Activity', 'Question Activity', 'Login & Sessions', 'Timeline'] as const;
  readonly tab = signal<ActivityTab>('Summary');
  readonly attemptId = signal('');
  readonly loading = signal(true);
  readonly exporting = signal(false);
  readonly error = signal('');
  readonly exportError = signal('');
  readonly tables = computed(() => {
    const report = this.report();
    return report && !this.loading() && !this.error() ? activityTables(report, this.filter(), this.tab(), this.attemptId()) : [];
  });

  constructor() {
    effect(onCleanup => {
      const tenant = this.tenant();
      const id = this.userId();
      const filter = this.filter();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void this.load(tenant, id, filter, controller.signal);
    });
  }

  apply(event: Event, form: HTMLFormElement) {
    event.preventDefault();
    this.attemptId.set('');
    const values = new FormData(form);
    this.filter.set({
      from: String(values.get('from') ?? ''),
      to: String(values.get('to') ?? ''),
      track: String(values.get('track') ?? ''),
      membership: String(values.get('membership') ?? ''),
      activity: String(values.get('activity') ?? ''),
      status: String(values.get('status') ?? ''),
      login: String(values.get('login') ?? '')
    });
  }

  reset(form: HTMLFormElement) {
    form.reset();
    this.attemptId.set('');
    this.filter.set({ ...emptyFilter });
  }

  selectTab(tab: ActivityTab) {
    this.attemptId.set('');
    this.tab.set(tab);
  }

  viewAttempt(id: string) {
    this.attemptId.set(id);
    this.tab.set('Question Activity');
  }

  private async load(tenant: string, id: string, filter: ActivityFilter, signal: AbortSignal) {
    this.loading.set(true);
    this.error.set('');
    this.exportError.set('');
    try {
      await loadSimulatorCatalog(tenant, signal);
      const query = Object.fromEntries(Object.entries({ from: filter.from, to: filter.to, track: filter.track })
        .filter(([, value]) => value));
      const result = await simulatorRequest<ActivityReport>(tenant, 'user-activity', { id, query, signal });
      if (!signal.aborted) this.loaded.set({ tenant, id, report: result });
    } catch (error) {
      if (!signal.aborted) this.error.set(error instanceof Error ? error.message : 'Could not load this activity report.');
    } finally {
      if (!signal.aborted) this.loading.set(false);
    }
  }

  async export(format: 'csv' | 'pdf') {
    if (!this.report() || this.exporting() || this.loading() || this.error()) return;
    this.exporting.set(true);
    this.exportError.set('');
    try {
      await downloadActivity(format, this.userId(), this.tab(), this.tables());
    } catch {
      this.exportError.set('Could not export this report. Try again.');
    } finally {
      this.exporting.set(false);
    }
  }
}
