import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { displayId, type WorkItem } from './board';
import { TYPE_ICONS } from './icons';

@Component({
  selector: 'app-work-items-table',
  imports: [LucideDynamicIcon, RouterLink],
  templateUrl: './work-items-table.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkItemsTableComponent {
  readonly items = input.required<WorkItem[]>();
  readonly editItem = output<WorkItem>();
  readonly byId = computed(() => new Map(this.items().map(item => [item.id, item])));
  readonly typeIcons = TYPE_ICONS;
  readonly displayId = displayId;
}
