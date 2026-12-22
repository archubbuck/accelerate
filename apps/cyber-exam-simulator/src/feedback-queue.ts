import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FeedbackDetails } from './feedback-details';
import { feedbackClassifications, feedbackTypes, type FeedbackEntry } from './feedback-dialog';
import type { ProductionCatalog } from './production-auth';
import { loadSimulatorCatalog, simulatorRequest } from './simulator-api';

interface StaffFeedbackItem extends FeedbackEntry { reviewedAt: string | null }
interface QueueItem { id: string; type: string; classification: string | null; excerpt: string; createdAt: string; reviewedAt: string | null }
interface QueuePage { items: QueueItem[]; before: string | null }
interface Catalog extends ProductionCatalog { tracks: { id: string; name: string }[] }

@Component({
  standalone: true,
  imports: [RouterLink, DatePipe, FeedbackDetails],
  templateUrl: './feedback-queue.html',
  styleUrl: './feedback-queue.css'
})
export class FeedbackQueue {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private activeTenant?: string;
  private readonly params = toSignal(this.route.paramMap, { requireSync: true });
  private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
  private readonly refresh = signal(0);
  readonly tenant = computed(() => this.params().get('tenant') ?? '');
  readonly id = computed(() => this.params().get('feedbackId'));
  readonly filters = computed(() => ({
    review: this.query().get('review') ?? 'unreviewed',
    q: this.query().get('q') ?? '',
    type: this.query().get('type') ?? '',
    classification: this.query().get('classification') ?? ''
  }));
  readonly types = Object.entries(feedbackTypes);
  readonly classifications = Object.entries(feedbackClassifications);
  readonly views = [
    { value: 'unreviewed', label: 'Needs review' },
    { value: 'reviewed', label: 'Reviewed' },
    { value: 'all', label: 'All' }
  ];
  readonly catalog = signal<Catalog | null>(null);
  readonly tracksById = computed(() => new Map(this.catalog()?.tracks.map(track => [track.id, track.name])));
  readonly signedIn = signal<boolean | null>(null);
  readonly queue = signal<QueuePage | null>(null);
  readonly item = signal<StaffFeedbackItem | null>(null);
  readonly busy = signal(false);
  readonly loadingMore = signal(false);
  readonly marking = signal(false);
  readonly error = signal('');
  readonly actionError = signal('');
  readonly receipt = signal('');

  constructor() {
    effect(onCleanup => {
      const tenant = this.tenant();
      const id = this.id();
      const filters = this.filters();
      this.refresh();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void this.load(tenant, id, filters, controller.signal);
    });
  }

  typeName(type: string) {
    return feedbackTypes[type as keyof typeof feedbackTypes] ?? type;
  }

  classificationName(classification: string) {
    return feedbackClassifications[classification as keyof typeof feedbackClassifications] ?? classification;
  }

  applyFilters(event: Event, form: HTMLFormElement) {
    event.preventDefault();
    const fields = new FormData(form);
    void this.router.navigate([], {
      relativeTo: this.route, queryParamsHandling: 'merge',
      queryParams: {
        q: String(fields.get('q') ?? '').trim() || null,
        type: fields.get('type') || null,
        classification: fields.get('classification') || null
      }
    });
  }

  reload() {
    this.refresh.update(value => value + 1);
  }

  private async load(tenant: string, id: string | null, filters: Record<string, string>, signal: AbortSignal) {
    if (this.activeTenant !== tenant) {
      this.activeTenant = tenant;
      this.signedIn.set(null);
      this.catalog.set(null);
    }
    this.busy.set(true);
    this.queue.set(null);
    this.item.set(null);
    this.error.set('');
    this.actionError.set('');
    this.receipt.set('');
    try {
      const catalog = await loadSimulatorCatalog<Catalog>(tenant, signal);
      const session = await simulatorRequest<{ signedIn: boolean }>(tenant, 'support-staff-session', { signal });
      if (signal.aborted) return;
      this.catalog.set(catalog);
      this.signedIn.set(session.signedIn);
      if (!session.signedIn) return;
      if (id) {
        const item = await simulatorRequest<StaffFeedbackItem>(tenant, 'feedback-staff-item', { id, signal });
        if (!signal.aborted) this.item.set(item);
      } else {
        const queue = await simulatorRequest<QueuePage>(tenant, 'feedback-queue', { query: filters, signal });
        if (!signal.aborted) this.queue.set(queue);
      }
    } catch (error) {
      if (!signal.aborted) this.error.set(error instanceof Error ? error.message : 'Could not load feedback.');
    } finally {
      if (!signal.aborted) this.busy.set(false);
    }
  }

  async loadMore() {
    const current = this.queue();
    if (!current?.before || this.loadingMore()) return;
    this.loadingMore.set(true);
    this.actionError.set('');
    try {
      const page = await simulatorRequest<QueuePage>(this.tenant(), 'feedback-queue', {
        query: { ...this.filters(), before: current.before }
      });
      if (this.queue() === current) this.queue.set({ items: [...current.items, ...page.items], before: page.before });
    } catch (error) {
      if (this.queue() === current) this.actionError.set(error instanceof Error ? error.message : 'Could not load more feedback.');
    } finally {
      this.loadingMore.set(false);
    }
  }

  async markReviewed() {
    const current = this.item();
    if (!current || current.reviewedAt || this.marking()) return;
    this.marking.set(true);
    this.actionError.set('');
    try {
      const item = await simulatorRequest<StaffFeedbackItem>(this.tenant(), 'feedback-staff-item', {
        id: current.id, body: {}
      });
      if (this.item() !== current) return;
      this.item.set(item);
      this.receipt.set('Feedback marked as reviewed.');
    } catch (error) {
      if (this.item() === current) this.actionError.set(error instanceof Error ? error.message : 'Could not mark the feedback as reviewed.');
    } finally {
      this.marking.set(false);
    }
  }
}
