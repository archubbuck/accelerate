import {
  ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, effect, inject, input, signal,
} from "@angular/core";
import { createDataTable, mountServerDataTable, type DataTableCell, type ServerDataTableOptions } from "@acceleratorsdk/ui/data-table";

/** The shared table with sorting, filtering, grouping, coloring and column visibility. */
@Component({
  selector: "acc-data-table",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: "",
})
export class AccDataTable {
  readonly caption = input.required<string>();
  readonly columns = input.required<readonly string[]>();
  readonly rows = input.required<readonly (readonly DataTableCell[])[]>();
  readonly hideCaption = input(false);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly ready = signal(false);
  private readonly render = computed(() => createDataTable({ hideCaption: this.hideCaption() }));

  constructor() {
    afterNextRender(() => this.ready.set(true));
    effect(() => {
      if (this.ready()) {
        this.host.nativeElement.replaceChildren(this.render()(this.caption(), [...this.columns()], this.rows()));
      }
    });
  }
}

/** The managed table with server-side pagination, sorting and filtering. */
@Component({
  selector: "acc-server-data-table",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: "",
})
export class AccServerDataTable<Row> {
  readonly options = input.required<ServerDataTableOptions<Row>>();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly ready = signal(false);

  constructor() {
    afterNextRender(() => this.ready.set(true));
    effect(onCleanup => {
      if (this.ready()) onCleanup(mountServerDataTable(this.host.nativeElement, this.options()));
    });
  }
}
