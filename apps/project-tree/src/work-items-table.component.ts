import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { displayId, type WorkItem } from './board';
import { TYPE_ICONS } from './icons';
import { formatFieldValue, visibleFields, type WorkItemType } from './work-item-types';

@Component({
  selector: 'app-work-items-table',
  imports: [LucideDynamicIcon, RouterLink],
  templateUrl: './work-items-table.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkItemsTableComponent {
  readonly items = input.required<WorkItem[]>();
  readonly types = input.required<WorkItemType[]>();
  readonly filter = signal('');
  readonly typesById = computed(() => new Map(this.types().map(type => [type.id, type])));
  readonly visibleItems = computed(() => this.items().filter(item => !this.filter() || item.type === this.filter()));
  readonly columns = computed(() => visibleFields(this.typesById().get(this.filter())));
  readonly formatFieldValue = formatFieldValue;
  readonly editItem = output<WorkItem>();
  readonly byId = computed(() => new Map(this.items().map(item => [item.id, item])));
  readonly typeIcons = TYPE_ICONS;
  readonly displayId = displayId;
}
