import { DatePipe } from '@angular/common';
import { afterNextRender, Component, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { supportCategories, supportLimits, supportPriorities, supportStatuses } from '../shared/support-options.mjs';
import { FeedbackDialog } from './feedback-dialog';
import { simulatorEndpoint, simulatorRequest } from './simulator-api';
import type { SupportStatus, Ticket } from './support-model';

@Component({
  selector: 'exam-support-ticket-detail',
  standalone: true,
  imports: [DatePipe, FeedbackDialog],
  templateUrl: './support-ticket-detail.html',
  styleUrl: './support-ticket-detail.css'
})
export class SupportTicketDetail {
  private readonly heading = viewChild<ElementRef<HTMLHeadingElement>>('heading');
  private readonly pending = new Map<'reply' | 'status', { value: string; key: string; ticket: string }>();

  readonly ticket = input.required<Ticket>();
  readonly tenant = input.required<string>();
  readonly tracks = input.required<readonly { id: string; name: string }[]>();
  readonly staff = input(false);
  readonly updated = output<Ticket>();
  readonly newTicket = output();
  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly feedbackReceipt = signal<string | null>(null);
  readonly endpoint = simulatorEndpoint;
  readonly draft = signal('');
  readonly selectedStatus = signal<SupportStatus | ''>('');
  readonly statuses = supportStatuses;
  readonly statusKeys = Object.keys(supportStatuses) as SupportStatus[];
  readonly categories = supportCategories;
  readonly priorities = supportPriorities;
  readonly limit = supportLimits.description;

  constructor() {
    afterNextRender(() => this.heading()?.nativeElement.focus());
  }

  trackName(id: string) {
    return this.tracks().find(track => track.id === id)?.name ?? id;
  }

  reply(event: Event) {
    event.preventDefault();
    const message = this.draft().trim();
    if (message) void this.save('reply', message);
  }

  changeStatus(event: Event) {
    event.preventDefault();
    const status = this.selectedStatus();
    if (status && status !== this.ticket().status) void this.save('status', status);
  }

  private async save(operation: 'reply' | 'status', value: string) {
    if (this.busy()) return;
    const ticket = this.ticket().id;
    let attempt = this.pending.get(operation);
    if (attempt?.value !== value || attempt.ticket !== ticket) {
      attempt = { key: crypto.randomUUID(), value, ticket };
      this.pending.set(operation, attempt);
    }
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      const item = await simulatorRequest<Ticket>(this.tenant(), this.staff() ? 'support-staff-ticket' : 'support-ticket', {
        body: { id: ticket, operation, submissionKey: attempt.key, [operation === 'status' ? 'status' : 'message']: value },
        signal: AbortSignal.timeout(15_000)
      });
      this.pending.delete(operation);
      if (operation === 'reply') this.draft.set('');
      else this.selectedStatus.set('');
      this.updated.emit(item);
      this.notice.set(operation === 'reply' ? 'Reply sent.' : 'Status updated.');
    } catch (error) {
      this.error.set(error instanceof Error && error.name !== 'TimeoutError'
        ? error.message : 'Could not confirm the update. Try again.');
    } finally {
      this.busy.set(false);
    }
  }
}
