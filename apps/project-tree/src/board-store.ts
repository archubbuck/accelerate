import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { toStoreSignal } from '@accelerate/angular/state';
import { createStore } from '@accelerate/ui/state';
import { STORAGE_KEY, loadBoard, parentOptions, removeItem } from './board';
import type { ItemFields, Point, WorkItem } from './board';

@Injectable({ providedIn: 'root' })
export class BoardStore {
  private readonly store = createStore(loadBoard({ getItem: key => window.localStorage.getItem(key) }));
  readonly board = toStoreSignal(this.store, inject(DestroyRef));
  readonly storageAvailable = signal(true);

  constructor() {
    const unsubscribe = this.store.subscribe(() => {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.store.getSnapshot()));
        this.storageAvailable.set(true);
      } catch {
        this.storageAvailable.set(false);
      }
    });
    inject(DestroyRef).onDestroy(unsubscribe);
  }

  save(item: WorkItem | null, fields: ItemFields, position: Point): void {
    this.store.update(board => {
      const parents = parentOptions(board.items, item?.id ?? 'new');
      const parentId = parents.some(parent => parent.id === fields.parentId) ? fields.parentId : '';
      const normalized = { ...fields, parentId, title: fields.title.trim() };
      if (item) {
        return {
          ...board,
          items: board.items.map(other => other.id === item.id ? { ...other, ...normalized } : other),
        };
      }
      const number = board.nextNumber;
      return {
        items: [...board.items, { ...normalized, ...position, id: `item-${number}`, number }],
        nextNumber: number + 1,
      };
    });
  }

  move(id: string, position: Point): void {
    this.store.update(board => ({
      ...board,
      items: board.items.map(item => item.id === id ? { ...item, ...position } : item),
    }));
  }

  remove(item: WorkItem): void {
    this.store.update(board => removeItem(board, item));
  }
}
