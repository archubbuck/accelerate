import { Component, DestroyRef, inject, InjectionToken, type OnInit } from "@angular/core";
import { AccButton, AccInlineNotice, AccSectionCard } from "@accelerate/angular/components";
import { toTableSignal } from "@accelerate/angular/tables";
import { createTable } from "@accelerate/ui/tables";
import { createScheduleData, type LegacyScheduleClient } from "./schedule-data";

export const SCHEDULE_CLIENT = new InjectionToken<LegacyScheduleClient>("SCHEDULE_CLIENT");

@Component({
  selector: "app-schedule-page",
  standalone: true,
  imports: [AccButton, AccInlineNotice, AccSectionCard],
  template: `
    <section accSectionCard class="acc-theme" aria-labelledby="schedule-heading">
      <h2 id="schedule-heading">Schedules</h2>
      <div accInlineNotice [accTone]="state().error ? 'error' : 'info'">
        @if (state().error) {
          Could not load schedules.
        } @else if (state().loading) {
          Loading schedules…
        } @else if (state().page?.total === 0) {
          No schedules found.
        }
      </div>
      @if (state().page; as page) {
        <table class="acc-table">
          <caption>Schedule list</caption>
          <thead><tr><th scope="col">Schedule</th></tr></thead>
          <tbody>
            @for (row of page.rows; track row.id) {
              <tr><td>{{ row.title }}</td></tr>
            }
          </tbody>
        </table>
        <button accButton type="button" accVariant="secondary"
          [disabled]="state().query.page === 0" (click)="changePage(-1)">
          Previous page
        </button>
        <button accButton type="button"
          [disabled]="(state().query.page + 1) * state().query.pageSize >= page.total"
          (click)="changePage(1)">
          Next page
        </button>
      }
      @if (state().error) {
        <button accButton type="button" (click)="reload()">Retry</button>
      }
    </section>
  `,
})
export class SchedulePage implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly table = createTable(createScheduleData(inject(SCHEDULE_CLIENT)), { page: 0, pageSize: 25 });
  readonly state = toTableSignal(this.table, this.destroyRef);

  constructor() {
    this.destroyRef.onDestroy(() => this.table.dispose());
  }

  ngOnInit() {
    this.reload();
  }

  reload() {
    void this.table.load();
  }

  changePage(delta: number) {
    const { query } = this.state();
    void this.table.load({ ...query, page: query.page + delta });
  }
}
