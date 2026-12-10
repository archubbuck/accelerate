import { afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { createDataTable } from '../../../packages/ui/src/data-table';
import { adminDemo } from './admin-demo';

@Component({
  selector: 'app-admin-activity',
  template: `
    <section class="acc-shell-content activity-content">
      <header class="admin-record-heading"><h1>Activity</h1></header>
      @if (error()) { <p role="alert">Could not load activity.</p> }
      <div #activityTable></div>
    </section>
  `,
  styles: `
    :host { display: block; }
    .activity-content { padding-block-start: var(--acc-space-3); }
    header { margin-block-end: var(--acc-space-3); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminActivityComponent {
  protected readonly error = signal(false);
  private readonly tableHost = viewChild.required<ElementRef<HTMLElement>>('activityTable');

  constructor() {
    const lifetime = new AbortController();
    inject(DestroyRef).onDestroy(() => lifetime.abort());
    afterNextRender(() => void this.render(lifetime.signal));
  }

  private async render(signal: AbortSignal): Promise<void> {
    try {
      const activity = await adminDemo.activity(signal);
      if (signal.aborted) return;
      const rows = activity.map(entry => entry.kind === 'Audit'
        ? [entry.timestamp, entry.kind, entry.action, entry.actor, entry.target, '', '', '', '']
        : [entry.timestamp, entry.kind, entry.message, '', '', entry.level, entry.service, entry.requestId ?? '', entry.traceId ?? '']);
      const render = createDataTable({ hideCaption: true });
      this.tableHost().nativeElement.replaceChildren(render('Activity',
        ['Time', 'Type', 'Event', 'Actor', 'Target', 'Level', 'Service', 'Request ID', 'Trace ID'], rows));
    } catch {
      if (!signal.aborted) this.error.set(true);
    }
  }
}
