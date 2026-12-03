import { z } from 'zod';
import { messageSchema, parsePage } from '../shared/page.ts';
import type { Message } from '../shared/page.ts';

const pagePrefix = 'accelerate.ui-builder.v1.page.';
const activeKey = 'accelerate.ui-builder.v1.active';
export const savedHistoryLimit = 60;

const savedSchema = z.object({
  id: z.string().uuid(),
  yaml: z.string(),
  messages: z.array(messageSchema).max(savedHistoryLimit),
  updatedAt: z.number().finite(),
});

export interface SavedPage {
  id: string;
  yaml: string;
  title: string;
  messages: Message[];
  updatedAt: number;
}

export function readPages(storage: Storage): SavedPage[] {
  const pages: SavedPage[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(pagePrefix)) continue;
    try {
      const entry = savedSchema.parse(JSON.parse(storage.getItem(key) ?? 'null'));
      if (key === pagePrefix + entry.id) pages.push({ ...entry, title: parsePage(entry.yaml).title });
    } catch {
      // An invalid entry should not hide the rest of the saved pages.
    }
  }
  return pages.sort((left, right) => right.updatedAt - left.updatedAt);
}

export function readActivePage(storage: Storage): string | null {
  return storage.getItem(activeKey);
}

export function setActivePage(storage: Storage, id: string | null): void {
  if (id === null) storage.removeItem(activeKey);
  else storage.setItem(activeKey, id);
}

export function savePage(storage: Storage, page: SavedPage): void {
  const { id, yaml, messages, updatedAt } = page;
  storage.setItem(pagePrefix + id, JSON.stringify({ id, yaml, messages, updatedAt }));
}
