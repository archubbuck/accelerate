import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  LucideArrowDown, LucideArrowDownUp, LucideArrowUp, LucideColumns3, LucideDynamicIcon,
  LucideFilter, LucideLayers, LucidePalette, LucidePlus, LucideX,
} from '@lucide/angular';
import { displayId, type WorkItem } from './board';
import { TYPE_ICONS } from './icons';
import { formatFieldValue, visibleFields, type WorkItemType } from './work-item-types';
import {
  buildWorkItemsView, COLOR_FIELDS, customColumnId, defaultView, loadWorkItemsView, needsValue,
  newRule, operatorsFor, saveWorkItemsView, updateFilter, viewFields,
  type FilterGroup, type FilterNode, type FilterRule, type SortRule, type WorkItemsView,
} from './work-items-view';

type ViewPanel = 'filters' | 'sort' | 'group' | 'color' | 'columns';
const COLUMNS = [
  { id: 'type', label: 'Type' }, { id: 'status', label: 'Status' },
  { id: 'priority', label: 'Priority' }, { id: 'parent', label: 'Parent' },
];

@Component({
  selector: 'app-work-items-table',
  imports: [LucideDynamicIcon, RouterLink, NgTemplateOutlet],
  templateUrl: './work-items-table.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkItemsTableComponent {
  private readonly document = inject(DOCUMENT);
  readonly items = input.required<WorkItem[]>();
  readonly types = input.required<WorkItemType[]>();
  readonly scope = input('');
  readonly states = input<string[]>([]);
  readonly loading = input(false);
  readonly unavailable = input(false);
  readonly view = signal(defaultView());

  constructor() {
    effect(() => {
      const scope = this.scope();
      this.view.set(loadWorkItemsView({
        getItem: key => this.document.defaultView?.localStorage.getItem(scope ? key + '.' + scope : key) ?? null,
      }));
    });
  }
  readonly panel = signal<ViewPanel | null>(null);
  readonly icons = {
    filter: LucideFilter, sort: LucideArrowDownUp, group: LucideLayers, color: LucidePalette,
    columns: LucideColumns3, add: LucidePlus, remove: LucideX, up: LucideArrowUp, down: LucideArrowDown,
  };
  readonly colorFields = COLUMNS.filter(column => COLOR_FIELDS.some(field => field === column.id));
  readonly typesById = computed(() => new Map(this.types().map(type => [type.id, type])));
  readonly fields = computed(() => viewFields(this.types(), this.items(), this.states()));
  readonly fieldsById = computed(() => new Map(this.fields().map(field => [field.id, field])));
  readonly groupFields = computed(() => this.fields().filter(field => field.options || field.kind === 'date'));
  readonly result = computed(() => buildWorkItemsView(this.items(), this.fieldsById(), this.view()));
  readonly columns = computed(() => visibleFields(this.typesById().get(this.view().type)).map(field => ({
    ...field, columnId: customColumnId(this.view().type, field.id),
  })));
  readonly columnOptions = computed(() => [
    ...COLUMNS, ...this.columns().map(field => ({ id: field.columnId, label: field.name })),
  ]);
  readonly hidden = computed(() => new Set(this.view().hidden));
  readonly visibleColumns = computed(() => this.columns().filter(field => !this.hidden().has(field.columnId)));
  readonly columnCount = computed(() => 1 + this.columnOptions().filter(field => !this.hidden().has(field.id)).length);
  readonly sorts = computed(() => this.view().sorts.filter(sort => this.fieldsById().has(sort.field)));
  readonly availableSorts = computed(() => this.fields().filter(field => !this.sorts().some(sort => sort.field === field.id)));
  readonly activeGroup = computed(() => this.fieldsById().get(this.view().group));
  readonly removeNode = () => null;
  readonly defaultView = defaultView;
  readonly operatorsFor = operatorsFor;
  readonly needsValue = needsValue;
  readonly formatFieldValue = formatFieldValue;
  readonly editItem = output<WorkItem>();
  readonly byId = computed(() => new Map(this.items().map(item => [item.id, item])));
  readonly typeIcons = TYPE_ICONS;
  readonly displayId = displayId;

  changeView(changes: Partial<WorkItemsView>): void {
    const view = { ...this.view(), ...changes };
    this.view.set(view);
    saveWorkItemsView({ setItem: (key, value) => this.document.defaultView?.localStorage.setItem(this.scope() ? key + '.' + this.scope() : key, value) }, view);
  }

  togglePanel(panel: ViewPanel): void {
    this.panel.update(current => current === panel ? null : panel);
  }

  closePanel(toolbar: HTMLElement, event: Event): void {
    const panel = this.panel();
    if (!panel || event.defaultPrevented) return;
    event.preventDefault();
    this.panel.set(null);
    toolbar.querySelector<HTMLButtonElement>(`[aria-controls="view-${panel}"]`)?.focus();
  }

  changeFilter(id: string, change: (node: FilterNode) => FilterNode | null): void {
    this.changeView({ filter: updateFilter(this.view().filter, id, change) });
  }

  addRule(group: FilterGroup): void {
    const rule = newRule(this.fields()[0]);
    this.changeFilter(group.id, () => ({ ...group, children: [...group.children, rule] }));
  }

  addGroup(group: FilterGroup): void {
    const child: FilterGroup = {
      kind: 'group', id: crypto.randomUUID(), mode: 'any', children: [newRule(this.fields()[0])],
    };
    this.changeFilter(group.id, () => ({ ...group, children: [...group.children, child] }));
  }

  changeRuleField(id: string, fieldId: string): void {
    const field = this.fieldsById().get(fieldId);
    if (field) this.changeFilter(id, () => newRule(field, id));
  }

  setGroupMode(group: FilterGroup, mode: FilterGroup['mode']): void {
    this.changeFilter(group.id, () => ({ ...group, mode }));
  }

  changeRule(rule: FilterRule, changes: Partial<Pick<FilterRule, 'operator' | 'value'>>): void {
    this.changeFilter(rule.id, () => ({ ...rule, ...changes }));
  }

  changeSort(index: number, sort: SortRule | null): void {
    const sorts = [...this.sorts()];
    sorts.splice(index, 1, ...(sort ? [sort] : []));
    this.changeView({ sorts });
  }

  addSort(): void {
    const field = this.availableSorts()[0];
    if (field) this.changeSort(this.sorts().length, { field: field.id, direction: 'asc' });
  }

  moveSort(index: number, offset: -1 | 1): void {
    const sorts = [...this.sorts()];
    const target = index + offset;
    if (target < 0 || target >= sorts.length) return;
    [sorts[index], sorts[target]] = [sorts[target], sorts[index]];
    this.changeView({ sorts });
  }

  toggleColumn(id: string): void {
    const hidden = [...this.hidden()];
    this.changeView({ hidden: hidden.includes(id) ? hidden.filter(value => value !== id) : [...hidden, id] });
  }

  rowColor(item: WorkItem): string | null {
    switch (this.view().color) {
      case 'type': return this.typesById().get(item.type)?.color ?? 'Task';
      case 'status': return item.status === 'Done' ? 'Milestone' : item.status === 'In progress' ? 'Amber' : 'Slate';
      case 'priority': return item.priority === 'High' ? 'Crimson' : item.priority === 'Medium' ? 'Amber' : 'Slate';
      default: return null;
    }
  }
}
