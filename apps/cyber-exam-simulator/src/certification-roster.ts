import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { simulatorEndpoint, simulatorRequest } from './simulator-api';

interface Certification { id: string; name: string }
interface RosterLearner {
  id: string;
  name: string | null;
  email: string | null;
  exam: boolean;
  study: boolean;
  subscription?: { exam: boolean; study: boolean };
  examAccess: string;
  studyAccess: string;
  subscriptionExpiresAt: string | null;
}
const accessFilters = [
  { key: 'all', label: 'All learners' },
  { key: 'allowed', label: 'Has access' },
  { key: 'unavailable', label: 'No access' }
] as const;
type AccessFilter = typeof accessFilters[number]['key'];
interface RosterPage { items: RosterLearner[]; before: string | null; counts: Record<AccessFilter, number> }

@Component({
  standalone: true,
  imports: [DatePipe, RouterLink],
  templateUrl: './certification-roster.html',
  styleUrl: './certification-roster.css'
})
export class CertificationRoster {
  private readonly params = toSignal(inject(ActivatedRoute).paramMap, { requireSync: true });
  private readonly refresh = signal(0);
  readonly tenant = computed(() => this.params().get('tenant') ?? '');
  readonly access = signal<'checking' | 'signed-out' | 'forbidden' | 'ready' | 'unavailable'>('checking');
  readonly tracks = signal<Certification[]>([]);
  readonly organization = signal('');
  readonly selectedTrack = signal('');
  readonly term = signal('');
  readonly accessFilters = accessFilters;
  readonly filter = signal<AccessFilter>('all');
  readonly exportLink = computed(() => simulatorEndpoint(this.tenant(), 'certification-roster', undefined, {
    track: this.selectedTrack(), search: this.term(), access: this.filter(), format: 'csv'
  }));
  readonly page = signal<RosterPage | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');

  constructor() {
    effect(onCleanup => {
      const tenant = this.tenant();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void this.checkAccess(tenant, controller.signal);
    });
    effect(onCleanup => {
      if (this.access() !== 'ready') return;
      const tenant = this.tenant();
      const track = this.selectedTrack();
      const term = this.term();
      const filter = this.filter();
      this.refresh();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      this.page.set(null);
      if (track) void this.load(tenant, track, term, filter, controller.signal);
    });
  }

  private async checkAccess(tenant: string, signal: AbortSignal) {
    this.access.set('checking');
    this.organization.set('');
    this.tracks.set([]);
    this.selectedTrack.set('');
    this.term.set('');
    this.filter.set('all');
    this.error.set('');
    try {
      const session = await simulatorRequest<{ signedIn: boolean; permissions: string[] }>(tenant, 'support-staff-session', { signal });
      if (signal.aborted) return;
      if (!session.signedIn || !session.permissions.includes('admin.certifications.read')) {
        this.access.set(session.signedIn ? 'forbidden' : 'signed-out');
        return;
      }
      const catalog = await simulatorRequest<{ name: string; tracks: Certification[] }>(tenant, 'catalog', { signal });
      if (signal.aborted) return;
      this.organization.set(catalog.name);
      this.tracks.set(catalog.tracks);
      this.selectedTrack.set(catalog.tracks[0]?.id ?? '');
      this.access.set('ready');
    } catch {
      if (!signal.aborted) this.access.set('unavailable');
    }
  }

  selectTrack(event: Event) {
    if (event.target instanceof HTMLSelectElement) this.selectedTrack.set(event.target.value);
  }

  search(event: Event) {
    event.preventDefault();
    if (event.currentTarget instanceof HTMLFormElement) {
      this.term.set(String(new FormData(event.currentTarget).get('search') ?? '').trim());
    }
  }

  retry() { this.refresh.update(value => value + 1); }

  more() {
    const previous = this.page();
    if (!this.loading() && previous?.before) {
      void this.load(this.tenant(), this.selectedTrack(), this.term(), this.filter(), undefined, previous);
    }
  }

  private async load(tenant: string, track: string, term: string, filter: AccessFilter, signal?: AbortSignal, previous?: RosterPage) {
    this.loading.set(true);
    this.error.set('');
    const active = () => !signal?.aborted && tenant === this.tenant()
      && track === this.selectedTrack() && term === this.term() && filter === this.filter();
    try {
      const next = await simulatorRequest<RosterPage>(tenant, 'certification-roster', {
        query: { track, access: filter, ...(term && { search: term }), ...(previous?.before && { before: previous.before }) },
        signal
      });
      if (active() && (!previous || previous === this.page())) {
        this.page.set({ ...next, items: previous ? [...previous.items, ...next.items] : next.items });
      }
    } catch (error) {
      if (active()) this.error.set(error instanceof Error ? error.message : 'Could not load the roster.');
    } finally {
      if (active()) this.loading.set(false);
    }
  }
}
