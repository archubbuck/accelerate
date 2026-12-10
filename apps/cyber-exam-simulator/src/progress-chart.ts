import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, effect, inject, input, signal } from '@angular/core';
import { renderChartPlot, type ChartPlotOptions } from '@acceleratorsdk/ui/components';

export interface ProgressAttempt {
  id: string;
  track: string;
  finishedAt: string;
  score: number;
  accuracy: number | null;
}

export interface ProgressMonth { month: string; count: number }

const attemptDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: '2-digit', timeZone: 'UTC' });
const monthDate = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

export function trendOptions(attempts: ProgressAttempt[]): ChartPlotOptions {
  const ordered = attempts.slice().reverse();
  return {
    label: 'Score and accuracy by scored exam, oldest to newest',
    kind: 'line',
    categories: ordered.map(item => attemptDate.format(new Date(item.finishedAt))),
    series: [
      { label: 'Score (%)', values: ordered.map(item => item.score) },
      { label: 'Answer accuracy (%)', values: ordered.map(item => item.accuracy ?? NaN) }
    ]
  };
}

export function monthlyOptions(months: ProgressMonth[]): ChartPlotOptions {
  const categories: string[] = [];
  const values: number[] = [];
  const counts = new Map(months.map(item => [item.month, item.count]));
  const start = months[0]?.month;
  const end = months.at(-1)?.month;
  if (start && end) {
    const first = new Date(start + '-01T00:00:00Z');
    const last = new Date(end + '-01T00:00:00Z');
    for (const month = first; month <= last; month.setUTCMonth(month.getUTCMonth() + 1)) {
      categories.push(monthDate.format(month));
      values.push(counts.get(month.toISOString().slice(0, 7)) ?? 0);
    }
  }
  return {
    label: 'Scored exams by month',
    kind: 'bar',
    categories,
    series: [{ label: 'Scored exams', values }]
  };
}

@Component({
  selector: 'app-progress-chart',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: ''
})
export class ProgressChart {
  readonly options = input.required<ChartPlotOptions>();
  readonly unit = input('');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly ready = signal(false);

  constructor() {
    afterNextRender(() => this.ready.set(true));
    effect(() => {
      if (this.ready()) {
        const element = this.host.nativeElement;
        const options = this.options();
        const chart = renderChartPlot(element.ownerDocument, options);
        const maximum = Math.max(1, ...options.series.flatMap(series => series.values.filter(Number.isFinite)));
        const scale = element.ownerDocument.createElement('p');
        scale.className = 'progress-chart-scale muted';
        scale.textContent = `Scale 0–${maximum}${this.unit()}`;
        chart.prepend(scale);
        element.replaceChildren(chart);
      }
    });
  }
}
