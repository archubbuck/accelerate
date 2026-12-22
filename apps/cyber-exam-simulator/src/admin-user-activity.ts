import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { loadSimulatorCatalog, simulatorRequest } from './simulator-api';
import { activityTables, type ActivityFilter, type ActivityReport, type ActivityTab } from './user-activity-tables';
import { downloadActivity } from './user-activity-export';

interface ActivityUser {
  id: string; name: string | null; email: string | null; status: string; role: string; joinedAt: string | null;
}
interface SearchPage { items: ActivityUser[]; before: string | null }

const emptyFilter: ActivityFilter = { from: '', to: '', track: '', membership: '', activity: '', status: '', login: '' };

@Component({
  standalone: true,
  imports: [DatePipe, RouterLink],
  templateUrl: './admin-user-activity.html',
  styleUrl: './admin-user-activity.css'
})
export class AdminUserActivity {
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.paramMap, { requireSync: true });
  readonly tenant = computed(() => this.params().get('tenant') ?? '');
  private readonly queryParams = toSignal(this.route.queryParamMap, { requireSync: true });
  readonly userId = computed(() => this.params().get('userId') ?? this.queryParams().get('user') ?? '');
  readonly phase = signal<'checking' | 'signed-out' | 'forbidden' | 'ready' | 'unavailable'>('checking');
  readonly searchTerm = signal('');
  readonly searchPage = signal<SearchPage | null>(null);
  readonly searching = signal(false);
  readonly searchError = signal('');
  private searchRequest?: AbortController;
  readonly filter = signal(emptyFilter);
  private readonly loaded = signal<{ tenant: string; id: string; report: ActivityReport } | null>(null);
  readonly report = computed(() => {
    const loaded = this.loaded();
    return this.phase() === 'ready' && loaded?.tenant === this.tenant() && loaded.id === this.userId() ? loaded.report : null;
  });
  readonly tabs = ['Summary', 'Exam Activity', 'Question Activity', 'Login & Sessions', 'Timeline'] as const;
  readonly tab = signal<ActivityTab>('Summary');
  readonly attemptId = signal('');
  readonly loading = signal(false);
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
      const controller = new AbortController();
      onCleanup(() => { controller.abort(); this.searchRequest?.abort(); });
      this.phase.set('checking');
      this.searchTerm.set('');
      this.searchPage.set(null);
      this.searchError.set('');
      this.searching.set(false);
      void this.checkAccess(tenant, controller.signal);
    });
    effect(() => {
      this.tenant();
      this.userId();
      this.filter.set({ ...emptyFilter });
      this.tab.set('Summary');
      this.attemptId.set('');
    });
    effect(onCleanup => {
      const tenant = this.tenant();
      const id = this.userId();
      const filter = this.filter();
      const phase = this.phase();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      if (phase !== 'ready' || !id) {
        this.loaded.set(null);
        this.loading.set(false);
        this.error.set('');
        return;
      }
      void this.load(tenant, id, filter, controller.signal);
    });
  }

  private async checkAccess(tenant: string, signal: AbortSignal) {
    try {
      await loadSimulatorCatalog(tenant, signal);
      const session = await simulatorRequest<{ signedIn: boolean; permissions: string[] }>(
        tenant, 'support-staff-session', { signal });
      if (!signal.aborted) this.phase.set(!session.signedIn ? 'signed-out'
        : session.permissions.includes('admin.users.read') ? 'ready' : 'forbidden');
    } catch {
      if (!signal.aborted) this.phase.set('unavailable');
    }
  }

  search(event: Event) {
    event.preventDefault();
    if (!(event.currentTarget instanceof HTMLFormElement)) return;
    const term = String(new FormData(event.currentTarget).get('search') ?? '').trim();
    this.searchRequest?.abort();
    this.searchTerm.set(term);
    this.searchPage.set(null);
    this.searchError.set('');
    this.searching.set(false);
    if (term) void this.findUsers(term);
  }

  more() {
    const current = this.searchPage();
    if (!this.searching() && current?.before) void this.findUsers(this.searchTerm(), current);
  }

  private async findUsers(term: string, current?: SearchPage) {
    if (this.phase() !== 'ready') return;
    this.searchRequest?.abort();
    const controller = new AbortController();
    this.searchRequest = controller;
    this.searching.set(true);
    this.searchError.set('');
    try {
      const query = { search: term, ...(current?.before && { before: current.before }) };
      const result = await simulatorRequest<SearchPage>(this.tenant(), 'user-activity', { query, signal: controller.signal });
      if (!controller.signal.aborted) this.searchPage.set({
        items: current ? [...current.items, ...result.items] : result.items, before: result.before
      });
    } catch (error) {
      if (!controller.signal.aborted) this.searchError.set(error instanceof Error ? error.message : 'Could not find users.');
    } finally {
      if (!controller.signal.aborted) this.searching.set(false);
    }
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
