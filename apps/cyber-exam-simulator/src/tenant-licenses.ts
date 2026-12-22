import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { loadSimulatorCatalog, simulatorRequest } from './simulator-api';

interface Learner { id: string; name: string | null; email: string | null; status: string; enrolled: boolean }
interface Seat extends Pick<Learner, 'id' | 'name' | 'email'> { slot: number; active: boolean }
interface Plan {
  configured: boolean;
  canPurchase: boolean;
  billingAvailable: boolean;
  canManageBilling: boolean;
  capacity: number;
  available: number;
  quantity: number;
  maxQuantity: number;
  paidThrough: string | null;
  status: string | null;
  cancelAtPeriodEnd: boolean;
  seats: Seat[];
  offer: { unitAmount: number; currency: string; interval: 'month' } | null;
}

@Component({
  standalone: true,
  imports: [CurrencyPipe, DatePipe, RouterLink],
  templateUrl: './tenant-licenses.html',
  styleUrl: './tenant-licenses.css'
})
export class TenantLicenses {
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.paramMap, { requireSync: true });
  readonly tenant = computed(() => this.params().get('tenant') ?? '');
  readonly checkout = this.route.snapshot.queryParamMap.get('checkout');
  readonly plan = signal<Plan | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly quantity = signal<number | null>(null);
  readonly learners = signal<{ items: Learner[]; before: string | null } | null>(null);
  readonly searchTerm = signal('');
  readonly searching = signal(false);
  readonly searchError = signal('');
  readonly assigned = computed(() => new Set(this.plan()?.seats.filter(item => item.active).map(item => item.id)));
  readonly hasSubscription = computed(() => {
    const status = this.plan()?.status;
    return Boolean(status && !['canceled', 'incomplete_expired'].includes(status));
  });

  constructor() {
    effect(onCleanup => {
      const tenant = this.tenant();
      const request = new AbortController();
      onCleanup(() => request.abort());
      this.plan.set(null);
      this.learners.set(null);
      this.searchError.set('');
      this.notice.set('');
      this.quantity.set(null);
      void this.load(tenant, request.signal);
    });
  }

  reload() { void this.load(this.tenant()); }

  private async load(tenant: string, signal?: AbortSignal) {
    this.loading.set(true);
    this.error.set('');
    try {
      await loadSimulatorCatalog(tenant, signal);
      const result = await simulatorRequest<Plan>(tenant, 'tenant-licenses', { signal });
      if (this.tenant() !== tenant || signal?.aborted) return;
      this.plan.set(result);
      this.quantity.set(result.quantity || null);
    } catch (error) {
      if (this.tenant() === tenant && !signal?.aborted) this.error.set(error instanceof Error ? error.message : 'Could not load tenant licenses.');
    } finally {
      if (this.tenant() === tenant && !signal?.aborted) this.loading.set(false);
    }
  }

  search(event: Event) {
    event.preventDefault();
    if (!(event.currentTarget instanceof HTMLFormElement) || this.searching()) return;
    this.searchTerm.set(String(new FormData(event.currentTarget).get('search') ?? '').trim());
    this.learners.set(null);
    void this.find();
  }

  async find(before?: string) {
    if (this.searching()) return;
    const tenant = this.tenant();
    const search = this.searchTerm();
    this.searching.set(true);
    this.searchError.set('');
    try {
      const next = await simulatorRequest<{ items: Learner[]; before: string | null }>(tenant, 'admin-users',
        { query: { search, status: 'active', ...(before && { before }) } });
      if (tenant !== this.tenant() || search !== this.searchTerm()) return;
      this.learners.set({ ...next, items: [...(before ? this.learners()?.items ?? [] : []), ...next.items.filter(item => item.enrolled)] });
    } catch (error) {
      if (tenant === this.tenant()) this.searchError.set(error instanceof Error ? error.message : 'Could not find learners.');
    } finally {
      this.searching.set(false);
    }
  }

  purchase(event: Event) {
    event.preventDefault();
    if (this.quantity() !== null) void this.mutate(this.hasSubscription() ? 'resize' : 'checkout', { quantity: this.quantity() });
  }

  async mutate(operation: string, data = {}) {
    if (this.saving() || this.loading()) return;
    const tenant = this.tenant();
    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      const result = await simulatorRequest<{ url?: string; pending?: boolean }>(tenant, 'tenant-licenses', { body: { operation, ...data } });
      if (tenant !== this.tenant()) return;
      if (result.url) {
        location.assign(result.url);
        return;
      }
      this.notice.set(result.pending ? 'Payment is pending. Complete it in Manage billing to add licenses.'
        : operation === 'assign' ? 'License assigned.' : operation === 'release' ? 'License released.' : 'License quantity updated.');
      await this.load(tenant);
    } catch (error) {
      if (tenant === this.tenant()) this.error.set(error instanceof Error ? error.message : 'Could not save the license change.');
    } finally {
      this.saving.set(false);
    }
  }
}
