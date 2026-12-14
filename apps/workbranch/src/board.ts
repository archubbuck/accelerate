import { builtInTypes } from './work-item-types.ts';
import type { CustomValues, WorkItemType } from './work-item-types';
export const STATUSES = ['To do', 'In progress', 'Done'] as const;
export const PRIORITIES = ['Low', 'Medium', 'High'] as const;

export interface ItemFields {
  title: string;
  description: string;
  type: string;
  customValues: CustomValues;
  status: typeof STATUSES[number];
  priority: typeof PRIORITIES[number];
  parentId: string;
}

export interface Point { x: number; y: number }

export interface WorkItem extends Omit<ItemFields, 'status' | 'priority'>, Point {
  status: string;
  priority: string;
  azure?: { url: string; parentUnavailable: boolean };
  id: string;
  number: number;
}

export interface Board {
  items: WorkItem[];
  types: WorkItemType[];
  nextNumber: number;
}

export const CARD_WIDTH = 218;
export const CARD_HEIGHT = 102;

export function displayId(item: WorkItem): string {
  return item.azure ? `#${item.number}` : `WB-${String(item.number).padStart(2, '0')}`;
}

export function parentOptions(items: WorkItem[], itemId: string): WorkItem[] {
  const excluded = new Set([itemId]);
  const children = new Map<string, WorkItem[]>();
  for (const item of items) {
    const siblings = children.get(item.parentId) ?? [];
    siblings.push(item);
    children.set(item.parentId, siblings);
  }
  const pending = [itemId];
  while (pending.length) {
    for (const child of children.get(pending.pop()!) ?? []) {
      if (excluded.has(child.id)) continue;
      excluded.add(child.id);
      pending.push(child.id);
    }
  }
  return items.filter(item => !excluded.has(item.id));
}

export function removeItem(board: Board, item: WorkItem): Board {
  return {
    ...board,
    items: board.items.filter(other => other.id !== item.id).map(other =>
      other.parentId === item.id ? { ...other, parentId: item.parentId } : other
    ),
  };
}

export function positionBelow(parent: WorkItem, items: WorkItem[]): Point {
  const y = parent.y + 166;
  for (let offset = 0; ; offset++) {
    const side = offset % 2 === 0 ? -1 : 1;
    const x = parent.x + side * Math.ceil(offset / 2) * (CARD_WIDTH + 24);
    const overlaps = items.some(item =>
      Math.abs(item.x - x) < CARD_WIDTH + 12 && Math.abs(item.y - y) < CARD_HEIGHT + 22
    );
    if (!overlaps) return { x, y };
  }
}

export function connector(parent: Point, child: Point): string {
  const start = { x: parent.x + CARD_WIDTH / 2, y: parent.y + CARD_HEIGHT };
  const end = { x: child.x + CARD_WIDTH / 2, y: child.y };
  const bend = Math.max(30, Math.abs(end.y - start.y) / 2);
  return `M ${start.x} ${start.y} C ${start.x} ${start.y + bend}, ${end.x} ${end.y - bend}, ${end.x} ${end.y}`;
}

const seed: Omit<WorkItem, 'customValues'>[] = [
  { id: 'launch', number: 1, x: 426, y: 32, title: 'Website launch', type: 'Milestone', status: 'In progress', priority: 'High', parentId: '', description: 'Launch the new website with a clear story, an accessible experience, and a smooth path to publication.' },
  { id: 'design', number: 2, x: 116, y: 198, title: 'Design system', type: 'Epic', status: 'In progress', priority: 'High', parentId: 'launch', description: 'Define the tokens and components used throughout the new site.' },
  { id: 'build', number: 3, x: 426, y: 198, title: 'Platform build', type: 'Epic', status: 'In progress', priority: 'High', parentId: 'launch', description: 'Build the core site and verify the layouts on mobile.' },
  { id: 'content', number: 4, x: 736, y: 198, title: 'Content & SEO', type: 'Epic', status: 'To do', priority: 'Medium', parentId: 'launch', description: 'Prepare launch content and baseline search metadata.' },
  { id: 'tokens', number: 5, x: 0, y: 364, title: 'Define design tokens', type: 'Task', status: 'Done', priority: 'Medium', parentId: 'design', description: 'Document the palette, typography, spacing, and elevation tokens.' },
  { id: 'components', number: 6, x: 244, y: 364, title: 'Core components', type: 'Task', status: 'In progress', priority: 'Medium', parentId: 'design', description: 'Build the shared buttons, fields, and navigation primitives.' },
  { id: 'overflow', number: 7, x: 488, y: 364, title: 'Fix mobile overflow', type: 'Bug', status: 'To do', priority: 'High', parentId: 'build', description: 'Check narrow viewports for horizontal scrolling in the header.' },
  { id: 'audit', number: 8, x: 736, y: 364, title: 'Audit page metadata', type: 'Task', status: 'Done', priority: 'Low', parentId: 'content', description: 'Inventory existing titles, descriptions, and shared previews.' },
];

export const STORAGE_KEY = 'accelerate.workbranch.v1';
const LEGACY_STORAGE_KEY = 'accelerate.project-tree.v1';

export function loadBoard(storage: Pick<Storage, 'getItem'>): Board {
  try {
    const saved: Board = JSON.parse(storage.getItem(STORAGE_KEY) ?? storage.getItem(LEGACY_STORAGE_KEY) ?? 'null');
    if (saved && Array.isArray(saved.items) && Number.isSafeInteger(saved.nextNumber)) {
      return {
        ...saved,
        types: Array.isArray(saved.types) && saved.types.length ? saved.types : builtInTypes(),
        items: saved.items.map(item => ({ ...item, customValues: item.customValues ?? {} })),
      };
    }
  } catch {
    // A blocked storage API or unreadable snapshot can fall back to the demo board.
  }
  return { items: seed.map(item => ({ ...item, customValues: {} })), types: builtInTypes(), nextNumber: seed.length + 1 };
}
