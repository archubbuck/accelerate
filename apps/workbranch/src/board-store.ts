import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { injectLogger } from '@accelerate/angular/logging';
import { toStoreSignal } from '@accelerate/angular/state';
import { createStore } from '@accelerate/ui/state';
import { STORAGE_KEY, loadBoard, parentOptions, removeItem } from './board';
import type { ItemFields, Point, WorkItem } from './board';
import { typeDefinitionError, type WorkItemType } from './work-item-types';

@Injectable({ providedIn: 'root' })
export class BoardStore {
  private readonly logger = injectLogger('board');
  private readonly store = createStore(loadBoard({ getItem: key => window.localStorage.getItem(key) }));
  readonly board = toStoreSignal(this.store, inject(DestroyRef));
  readonly storageAvailable = signal(true);

  constructor() {
    const unsubscribe = this.store.subscribe(() => {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.store.getSnapshot()));
        if (!this.storageAvailable()) this.logger.info('Board storage recovered');
        this.storageAvailable.set(true);
      } catch {
        if (this.storageAvailable()) this.logger.warn('Board storage unavailable');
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
        ...board,
        items: [...board.items, { ...normalized, ...position, id: `item-${number}`, number }],
        nextNumber: number + 1,
      };
    });
    this.logger.info(item ? 'Work item updated' : 'Work item created');
  }

  saveType(type: WorkItemType): string {
    const board = this.store.getSnapshot();
    const error = typeDefinitionError(type, board.types, board.items.map(item => item.customValues));
    if (error) return error;
    this.store.update(current => ({
      ...current,
      types: current.types.some(other => other.id === type.id)
        ? current.types.map(other => other.id === type.id ? type : other)
        : [...current.types, type],
    }));
    this.logger.info('Work item type saved');
    return '';
  }

  setParent(childId: string, parentId: string): boolean {
    const board = this.store.getSnapshot();
    const child = board.items.find(item => item.id === childId);
    if (!child || (parentId && !parentOptions(board.items, childId).some(item => item.id === parentId))) return false;
    if (child.parentId === parentId) return true;

    this.store.update(current => ({
      ...current,
      items: current.items.map(item => item.id === childId ? { ...item, parentId } : item),
    }));
    this.logger.info(parentId ? 'Work item parent changed' : 'Work item parent removed');
    return true;
  }

  move(id: string, position: Point): void {
    this.store.update(board => ({
      ...board,
      items: board.items.map(item => item.id === id ? { ...item, ...position } : item),
    }));
  }

  remove(item: WorkItem): void {
    this.store.update(board => removeItem(board, item));
    this.logger.info('Work item removed');
  }
}
