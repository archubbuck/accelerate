import { Component, computed, input } from "@angular/core";
import { AccServerDataTable } from "@acceleratorsdk/angular/components";
import { workItems, type View } from "./work-items.js";

@Component({
  selector: "work-items-table",
  standalone: true,
  imports: [AccServerDataTable],
  template: `<acc-server-data-table [options]="options()" />`,
})
export class WorkItemsTable {
  readonly view = input.required<View>();
  readonly options = computed(() => workItems(this.view()));
}
