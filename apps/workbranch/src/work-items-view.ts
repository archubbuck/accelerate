import { displayId, PRIORITIES, STATUSES, type WorkItem } from './board.ts';
import { fieldValueError, visibleFields, type FieldKind, type WorkItemType } from './work-item-types.ts';

export interface ViewField {
  id: string;
  label: string;
  kind: FieldKind;
  options?: { value: string; label: string }[];
  read: (item: WorkItem) => string;
  labelFor?: (value: string) => string;
  typeId?: string;
}

const OPERATORS = {
  contains: 'contains', excludes: 'does not contain', is: 'is', isNot: 'is not',
  before: 'is before', after: 'is after', less: 'is less than', more: 'is greater than',
  empty: 'is empty', filled: 'is not empty',
} as const;
type Operator = keyof typeof OPERATORS;

export interface FilterRule {
  kind: 'rule';
  id: string;
  field: string;
  operator: Operator;
  value: string;
}
export interface FilterGroup {
  kind: 'group';
  id: string;
  mode: 'all' | 'any';
  children: FilterNode[];
}
export type FilterNode = FilterRule | FilterGroup;
export interface SortRule { field: string; direction: 'asc' | 'desc' }
export const COLOR_FIELDS = ['type', 'status', 'priority'] as const;
export interface WorkItemsView {
  type: string;
  filter: FilterGroup;
  sorts: SortRule[];
  group: string;
  color: '' | typeof COLOR_FIELDS[number];
  hidden: string[];
}

const VIEW_KEY = 'accelerate.workbranch.work-items-view.v1';
const LEGACY_VIEW_KEY = 'accelerate.project-tree.work-items-view.v1';
const comparable = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const options = (values: readonly string[]) => values.map(value => ({ value, label: value }));

export function defaultView(): WorkItemsView {
  return { type: '', filter: { id: 'root', kind: 'group', mode: 'all', children: [] }, sorts: [], group: '', color: '', hidden: [] };
}

export function newRule(field: ViewField, id: string = crypto.randomUUID()): FilterRule {
  return { kind: 'rule', id, field: field.id, operator: operatorsFor(field)[0].value, value: '' };
}

export function operatorsFor(field: ViewField) {
  let keys: Operator[];
  switch (field.kind) {
    case 'text':
    case 'multiline': keys = ['contains', 'excludes', 'is', 'isNot']; break;
    case 'number': keys = ['is', 'isNot', 'less', 'more']; break;
    case 'date': keys = ['is', 'isNot', 'before', 'after']; break;
    default: keys = ['is', 'isNot']; break;
  }
  return [...keys, 'empty' as const, 'filled' as const].map(value => ({ value, label: OPERATORS[value] }));
}

export function needsValue(operator: Operator): boolean {
  return operator !== 'empty' && operator !== 'filled';
}

export function viewFields(types: WorkItemType[], items: WorkItem[], knownStates: string[] = []): ViewField[] {
  const typeOptions = types.map(type => ({ value: type.id, label: type.name }));
  const parentOptions = items.map(item => ({ value: item.id, label: `${item.title} (${displayId(item)})` }));
  const labels = (choices: { value: string; label: string }[]) => {
    const lookup = new Map(choices.map(choice => [choice.value, choice.label]));
    return (value: string) => lookup.get(value) ?? value;
  };
  const connected = items.some(item => item.azure);
  const statuses = connected ? [...new Set([...knownStates, ...items.map(item => item.status)].filter(Boolean))].sort() : STATUSES;
  const priorities = connected ? [...new Set(items.map(item => item.priority).filter(Boolean))].sort(comparable.compare) : PRIORITIES;
  return [
    { id: 'title', label: 'Work item', kind: 'text', read: item => item.title },
    { id: 'id', label: 'ID', kind: 'text', read: displayId },
    { id: 'description', label: 'Description', kind: 'multiline', read: item => item.description },
    { id: 'type', label: 'Type', kind: 'picklist', options: typeOptions, read: item => item.type, labelFor: labels(typeOptions) },
    { id: 'status', label: 'Status', kind: 'picklist', options: options(statuses), read: item => item.status },
    { id: 'priority', label: 'Priority', kind: 'picklist', options: options(priorities), read: item => item.priority },
    { id: 'parent', label: 'Parent', kind: 'picklist', options: parentOptions, read: item => item.parentId, labelFor: labels(parentOptions) },
    ...types.flatMap(type => visibleFields(type).map((field): ViewField => ({
      id: customColumnId(type.id, field.id), label: `${type.name} · ${field.name}`, kind: field.kind, typeId: type.id,
      options: field.kind === 'picklist' ? options(field.options) : field.kind === 'boolean'
        ? [{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }] : undefined,
      labelFor: field.kind === 'boolean' ? value => value === 'true' ? 'Yes' : 'No' : undefined,
      read: item => item.type === type.id ? item.customValues[field.id] ?? '' : '',
    }))),
  ];
}

export function customColumnId(typeId: string, fieldId: string): string {
  return JSON.stringify([typeId, fieldId]);
}

export function updateFilter(group: FilterGroup, id: string, change: (node: FilterNode) => FilterNode | null): FilterGroup {
  if (group.id === id) {
    const next = change(group);
    return next?.kind === 'group' ? next : group;
  }
  return {
    ...group,
    children: group.children.flatMap(node => {
      if (node.id === id) return change(node) ?? [];
      return node.kind === 'group' ? updateFilter(node, id, change) : node;
    }),
  };
}

function compileFilter(group: FilterGroup, fields: Map<string, ViewField>): { count: number; test: (item: WorkItem) => boolean } {
  const tests = group.children.flatMap(node => {
    if (node.kind === 'group') {
      const nested = compileFilter(node, fields);
      return nested.count ? [nested] : [];
    }
    const field = fields.get(node.field);
    if (!field || !operatorsFor(field).some(operator => operator.value === node.operator)) return [];
    const input = node.value.trim();
    if (needsValue(node.operator) && (!input ||
      (field.options && !field.options.some(option => option.value === node.value)) ||
      ((field.kind === 'number' || field.kind === 'date') && fieldValueError({
        name: field.label, kind: field.kind, required: false, options: [],
      }, input)))) return [];
    const test = (item: WorkItem) => {
      if (field.typeId && field.typeId !== item.type) return false;
      const raw = field.read(item);
      const value = raw.trim();
      if (node.operator === 'empty') return !value;
      if (node.operator === 'filled') return !!value;
      if (!value) return false;
      const text = value.toLowerCase();
      const query = input.toLowerCase();
      const equals = field.options ? raw === node.value : field.kind === 'number' ? Number(value) === Number(input) : text === query;
      switch (node.operator) {
        case 'contains': return text.includes(query);
        case 'excludes': return !text.includes(query);
        case 'is': return equals;
        case 'isNot': return !equals;
        case 'before': return value < input;
        case 'after': return value > input;
        case 'less': return Number(value) < Number(input);
        case 'more': return Number(value) > Number(input);
      }
    };
    return [{ count: 1, test }];
  });
  return {
    count: tests.reduce((count, entry) => count + entry.count, 0),
    test: item => !tests.length || (group.mode === 'all'
      ? tests.every(entry => entry.test(item))
      : tests.some(entry => entry.test(item))),
  };
}

function compare(field: ViewField, a: string, b: string, direction = 1): number {
  if (!a.trim() || !b.trim()) return Number(!a.trim()) - Number(!b.trim());
  if (field.kind === 'number') return direction * (Number(a) - Number(b));
  if (field.id === 'status' || field.id === 'priority' || field.kind === 'boolean') {
    const rank = (value: string) => field.options?.findIndex(option => option.value === value) ?? 0;
    return direction * (rank(a) - rank(b));
  }
  return direction * comparable.compare(field.labelFor?.(a) ?? a, field.labelFor?.(b) ?? b);
}

export function buildWorkItemsView(items: WorkItem[], fields: Map<string, ViewField>, view: WorkItemsView) {
  const filter = compileFilter(view.filter, fields);
  const sorts = view.sorts.flatMap(sort => {
    const field = fields.get(sort.field);
    return field ? [{ field, direction: sort.direction === 'asc' ? 1 : -1 }] : [];
  });
  const rows = items.filter(item => (!view.type || item.type === view.type) && filter.test(item));
  if (sorts.length) {
    rows.sort((a, b) => {
      for (const sort of sorts) {
        const order = compare(sort.field, sort.field.read(a), sort.field.read(b), sort.direction);
        if (order) return order;
      }
      return 0;
    });
  }
  const group = fields.get(view.group);
  if (!group) return { count: rows.length, filterCount: filter.count, groups: [{ value: '', label: '', rows }] };

  const buckets = new Map<string, WorkItem[]>();
  for (const item of rows) {
    const value = group.read(item);
    const bucket = buckets.get(value) ?? [];
    bucket.push(item);
    buckets.set(value, bucket);
  }
  const groups = [...buckets].sort(([a], [b]) => compare(group, a, b)).map(([value, rows]) => ({
    value, label: value ? group.labelFor?.(value) ?? value : group.id === 'parent' ? 'No parent' : 'Empty', rows,
  }));
  return { count: rows.length, filterCount: filter.count, groups };
}

function isFilterNode(value: unknown): value is FilterNode {
  if (!value || typeof value !== 'object' || !('id' in value) || typeof value.id !== 'string' || !('kind' in value)) return false;
  if (value.kind === 'group') {
    return 'mode' in value && (value.mode === 'all' || value.mode === 'any') &&
      'children' in value && Array.isArray(value.children) && value.children.every(isFilterNode);
  }
  return value.kind === 'rule' && 'field' in value && typeof value.field === 'string' &&
    'operator' in value && typeof value.operator === 'string' && Object.hasOwn(OPERATORS, value.operator) &&
    'value' in value && typeof value.value === 'string';
}

export function loadWorkItemsView(storage: Pick<Storage, 'getItem'>): WorkItemsView {
  const defaults = defaultView();
  try {
    const view = JSON.parse(storage.getItem(VIEW_KEY) ?? storage.getItem(LEGACY_VIEW_KEY) ?? 'null') as Partial<WorkItemsView> | null;
    if (!view) return defaults;
    return {
      type: typeof view.type === 'string' ? view.type : defaults.type,
      filter: isFilterNode(view.filter) && view.filter.kind === 'group' ? view.filter : defaults.filter,
      sorts: Array.isArray(view.sorts) ? view.sorts.filter(sort => sort && typeof sort.field === 'string' &&
        (sort.direction === 'asc' || sort.direction === 'desc')) : defaults.sorts,
      group: typeof view.group === 'string' ? view.group : defaults.group,
      color: view.color && COLOR_FIELDS.includes(view.color) ? view.color : defaults.color,
      hidden: Array.isArray(view.hidden) ? view.hidden.filter(id => typeof id === 'string') : defaults.hidden,
    };
  } catch {
    return defaults;
  }
}

export function saveWorkItemsView(storage: Pick<Storage, 'setItem'>, view: WorkItemsView): void {
  try {
    storage.setItem(VIEW_KEY, JSON.stringify(view));
  } catch {
    // View controls still work for the current page when storage is unavailable.
  }
}
