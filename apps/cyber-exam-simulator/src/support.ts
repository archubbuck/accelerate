import { DatePipe } from '@angular/common';
import { afterNextRender, Component, computed, effect, ElementRef, inject, Injector, input, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { supportCategories, supportLimits, supportPriorities } from '../shared/support-options.mjs';
import { simulatorRequest } from './simulator-api';

interface TicketSummary {
  id: string;
  reference: string;
  subject: string;
  category: keyof typeof supportCategories;
  priority: keyof typeof supportPriorities;
  status: 'open' | 'waiting' | 'resolved';
  updatedAt: string;
}

interface TicketContext {
  type: 'exam' | 'readiness';
  id: string;
  track: string;
  date: string;
}

interface Ticket extends TicketSummary {
  description: string;
  createdAt: string;
  context: TicketContext | null;
}

interface ContextOptions { attempts: TicketContext[]; reports: TicketContext[] }

@Component({
  selector: 'exam-support',
  standalone: true,
  imports: [DatePipe, RouterLink],
  templateUrl: './support.html',
  styleUrl: './support.css'
})
export class Support {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly params = toSignal(this.route.paramMap, { requireSync: true });
  private readonly heading = viewChild<ElementRef<HTMLHeadingElement>>('heading');
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('newTicket');
  private readonly refresh = signal(0);
  private submission: { payload: string; key: string } | null = null;

  readonly tracks = input.required<readonly { id: string; name: string }[]>();
  readonly tenant = computed(() => this.params().get('tenant') ?? '');
  readonly ticketId = computed(() => this.params().get('ticketId'));
  readonly ticket = signal<Ticket | null>(null);
  readonly history = signal<TicketSummary[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly submitting = signal(false);
  readonly formError = signal('');
  readonly contextOptions = signal<ContextOptions | null>(null);
  readonly contextLoading = signal(false);
  readonly contextError = signal(false);
  readonly categories = supportCategories;
  readonly priorities = supportPriorities;
  readonly categoryKeys = Object.keys(supportCategories) as (keyof typeof supportCategories)[];
  readonly priorityKeys = Object.keys(supportPriorities) as (keyof typeof supportPriorities)[];
  readonly limits = supportLimits;
  readonly statusLabels = { open: 'Open', waiting: 'Waiting for learner', resolved: 'Resolved' };

  constructor() {
    effect(onCleanup => {
      const tenant = this.tenant();
      const id = this.ticketId();
      this.refresh();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void this.load(tenant, id, controller.signal);
    });
  }

  private async load(tenant: string, id: string | null, signal: AbortSignal) {
    this.loading.set(true);
    this.ticket.set(null);
    this.history.set([]);
    this.error.set('');
    try {
      if (id) {
        const ticket = await simulatorRequest<Ticket>(tenant, 'support-ticket', { id, signal });
        if (!signal.aborted) this.ticket.set(ticket);
      } else {
        const history = await simulatorRequest<TicketSummary[]>(tenant, 'support-tickets', { signal });
        if (!signal.aborted) this.history.set(history);
      }
    } catch (error) {
      if (!signal.aborted) this.error.set(error instanceof Error ? error.message : 'Could not load support tickets.');
    } finally {
      if (!signal.aborted) {
        this.loading.set(false);
        afterNextRender(() => this.heading()?.nativeElement.focus(), { injector: this.injector });
      }
    }
  }

  reload() {
    this.refresh.update(count => count + 1);
  }

  trackName(id: string) {
    return this.tracks().find(track => track.id === id)?.name ?? id;
  }

  openTicketForm() {
    this.dialog().nativeElement.showModal();
    if (!this.contextOptions()) void this.loadContextOptions();
  }

  async loadContextOptions() {
    if (this.contextLoading()) return;
    this.contextLoading.set(true);
    this.contextError.set(false);
    this.contextOptions.set(null);
    try {
      this.contextOptions.set(await simulatorRequest<ContextOptions>(this.tenant(), 'support-context'));
    } catch {
      this.contextError.set(true);
    } finally {
      this.contextLoading.set(false);
    }
  }

  closeTicketForm(event?: Event) {
    event?.preventDefault();
    if (!this.submitting()) this.dialog().nativeElement.close();
  }

  async submit(event: Event) {
    event.preventDefault();
    if (this.submitting() || !(event.currentTarget instanceof HTMLFormElement)) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const subject = String(fields.get('subject') ?? '').trim();
    const description = String(fields.get('description') ?? '').trim();
    if (!subject || !description) {
      this.formError.set('Enter a subject and description.');
      form.querySelector<HTMLElement>(subject ? 'textarea' : 'input')?.focus();
      return;
    }
    const [type, id] = String(fields.get('context') ?? '').split(':');
    const body = {
      subject, description, category: fields.get('category'), priority: fields.get('priority'),
      context: type && id ? { type, id } : null
    };
    const payload = JSON.stringify(body);
    if (this.submission?.payload !== payload) this.submission = { payload, key: crypto.randomUUID() };
    this.submitting.set(true);
    this.formError.set('');
    try {
      const tenant = this.tenant();
      const ticket = await simulatorRequest<Ticket>(tenant, 'support-tickets', {
        body: { ...body, submissionKey: this.submission.key }, signal: AbortSignal.timeout(15_000)
      });
      this.submission = null;
      form.reset();
      this.dialog().nativeElement.close();
      await this.router.navigate(['/t', tenant, 'support', ticket.id]);
    } catch (error) {
      this.formError.set(error instanceof Error && error.name !== 'TimeoutError'
        ? error.message : 'Could not confirm submission. Try again.');
    } finally {
      this.submitting.set(false);
    }
  }
}
