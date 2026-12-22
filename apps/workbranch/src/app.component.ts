import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { LucideGitBranch as GitBranch, LucideDynamicIcon, LucideGripHorizontal as GripHorizontal, LucideMaximize as Maximize, LucideMinus as Minus, LucidePlus as Plus } from '@lucide/angular';
import { ActivatedRoute } from '@angular/router';
import { WorkItemsTableComponent } from './work-items-table.component';
import { BoardStore } from './board-store';
import { CARD_HEIGHT, CARD_WIDTH, STATUSES, connector, displayId, parentOptions, positionBelow } from './board';
import type { ItemFields, Point, WorkItem } from './board';
import { TYPE_ICONS } from './icons';
import { ItemEditorComponent } from './item-editor.component';
import type { EditorSession } from './item-editor.component';
import { applyDefaults, needsFieldInput } from './work-item-types';

type CanvasFields = Pick<ItemFields, 'title' | 'type' | 'status'>;

const ARROW_DIRECTIONS: Record<string, Point> = {
  ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 },
};

interface View extends Point { scale: number }

interface Gesture {
  pointerId: number;
  start: Point;
  view: View;
  item: WorkItem | undefined;
  moved: boolean;
}

@Component({
  selector: 'app-workspace',
  host: { class: 'workspace-route' },
  imports: [LucideDynamicIcon, ItemEditorComponent, WorkItemsTableComponent],
  templateUrl: './app.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {
  private readonly store = inject(BoardStore);
  private readonly destroyRef = inject(DestroyRef);
  private readonly viewport = viewChild<ElementRef<HTMLElement>>('viewport');
  private readonly quickAddTool = viewChild<ElementRef<HTMLButtonElement>>('quickAddTool');
  private readonly tableHeading = viewChild<ElementRef<HTMLElement>>('tableHeading');
  readonly showTable = inject(ActivatedRoute).snapshot.data['showTable'] === true;
  private gesture?: Gesture;
  private linkGesture?: { pointerId: number; parentId: string; start: Point };
  private readonly touches = new Map<number, Point>();
  private focusBeforeEditor?: HTMLElement;
  readonly view = signal<View>({ x: 0, y: 0, scale: 1 });
  readonly size = signal({ width: 0, height: 0 });
  readonly dragging = signal(false);
  readonly preview = signal<(Point & { id: string }) | null>(null);
  readonly placing = signal(false);
  readonly linkFrom = signal<string | null>(null);
  readonly selectedLink = signal<string | null>(null);
  readonly linkMessage = signal('');
  private readonly linkPoint = signal<Point | null>(null);
  readonly editor = signal<EditorSession | null>(null);
  readonly items = computed(() => this.store.board().items);
  readonly types = computed(() => this.store.board().types);
  readonly activeTypes = computed(() => this.types().filter(type => !type.archived));
  readonly typesById = computed(() => new Map(this.types().map(type => [type.id, type])));
  readonly nodes = computed(() => {
    const preview = this.preview();
    return this.items().map(item => preview?.id === item.id ? { ...item, ...preview } : item);
  });
  readonly parents = computed(() => parentOptions(this.items(), this.editor()?.item?.id ?? 'new'));
  readonly childCount = computed(() => this.items().filter(item => item.parentId === this.editor()?.item?.id).length);
  readonly zoomPercent = computed(() => Math.round(this.view().scale * 100));
  readonly edges = computed(() => {
    const byId = new Map(this.nodes().map(item => [item.id, item]));
    return this.nodes().flatMap(item => {
      const parent = byId.get(item.parentId);
      return parent ? [{ id: item.id, color: this.typesById().get(parent.type)?.color ?? 'Task', path: connector(parent, item) }] : [];
    });
  });
  readonly linkPreview = computed(() => {
    const point = this.linkPoint();
    const parent = this.nodes().find(item => item.id === this.linkFrom());
    return point && parent ? connector(parent, { x: point.x - CARD_WIDTH / 2, y: point.y }) : '';
  });
  readonly bounds = computed(() => {
    const items = this.nodes();
    if (!items.length) return { x: 0, y: 0, width: CARD_WIDTH, height: CARD_HEIGHT };
    const x = Math.min(...items.map(item => item.x));
    const y = Math.min(...items.map(item => item.y));
    return {
      x, y,
      width: Math.max(...items.map(item => item.x)) + CARD_WIDTH - x,
      height: Math.max(...items.map(item => item.y)) + CARD_HEIGHT - y,
    };
  });
  readonly icons = { GitBranch, GripHorizontal, Maximize, Minus, Plus };
  readonly typeIcons = TYPE_ICONS;
  readonly statuses = STATUSES;
  readonly displayId = displayId;

  ngAfterViewInit(): void {
    const viewport = this.viewport()?.nativeElement;
    if (!viewport) return;
    const observer = new ResizeObserver(([entry]) => {
      const previous = this.size();
      const { width, height } = entry.contentRect;
      this.size.set({ width, height });
      if (!previous.width) {
        this.fit(width < 650 ? 0.70 : 0.30);
      } else {
        this.view.update(view => ({
          ...view,
          x: view.x + (width - previous.width) / 2,
          y: view.y + (height - previous.height) / 2,
        }));
      }
    });
    observer.observe(viewport);
    const wheel = (event: WheelEvent) => {
      const { deltaMode, deltaY } = event;
      if (!deltaY) return;
      event.preventDefault();
      const pixelsPerUnit = deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
        : deltaMode === WheelEvent.DOM_DELTA_PAGE ? viewport.clientHeight : 1;
      this.zoom(Math.exp(-deltaY * pixelsPerUnit * 0.002), this.viewportPoint(event));
    };
    viewport.addEventListener('wheel', wheel, { passive: false });
    this.destroyRef.onDestroy(() => {
      observer.disconnect();
      viewport.removeEventListener('wheel', wheel);
    });
  }

  fit(minimum = 0.15): void {
    const { width, height } = this.size();
    if (!width) return;
    const bounds = this.bounds();
    const topPadding = 60;
    const bottomPadding = width <= 720 ? 68 : 134;
    const availableHeight = height - topPadding - bottomPadding;
    const scale = Math.max(minimum, Math.min(1.04, (width - 50) / bounds.width, availableHeight / bounds.height));
    this.view.set({
      x: (width - bounds.width * scale) / 2 - bounds.x * scale,
      y: topPadding + Math.max(0, (availableHeight - bounds.height * scale) / 2) - bounds.y * scale,
      scale,
    });
  }

  zoom(factor: number, at = this.viewCenter(), from = at): void {
    this.view.update(view => {
      const scale = Math.min(2, Math.max(0.15, view.scale * factor));
      return {
        x: at.x - (from.x - view.x) * scale / view.scale,
        y: at.y - (from.y - view.y) * scale / view.scale,
        scale,
      };
    });
  }

  private viewCenter(): Point {
    const { width, height } = this.size();
    return { x: width / 2, y: height / 2 };
  }

  private viewportPoint(event: MouseEvent): Point {
    const rect = this.viewport()!.nativeElement.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  private placeAt(point: Point): void {
    const { x, y, scale } = this.view();
    const session = this.newItemSession({
      x: (point.x - x) / scale - CARD_WIDTH / 2,
      y: (point.y - y) / scale - CARD_HEIGHT / 2,
    });
    const fields = { ...session.fields, title: 'New work item' };
    if (needsFieldInput(this.typesById().get(fields.type), fields.customValues)) {
      this.openEditor({ ...session, fields });
      return;
    }
    this.store.save(null, fields, session.position);
  }

  placeInCenter(): void {
    this.placeAt(this.viewCenter());
  }

  togglePlacement(): void {
    if (this.placing()) {
      this.placing.set(false);
      this.quickAddTool()?.nativeElement.focus({ preventScroll: true });
    } else {
      this.placing.set(true);
      this.viewport()?.nativeElement.focus({ preventScroll: true });
    }
  }

  private openEditor(session: EditorSession): void {
    this.focusBeforeEditor = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    this.placing.set(false);
    this.cancelLink();
    this.editor.set(session);
  }

  private newItemSession(position: Point, parentId = ''): EditorSession {
    const type = this.activeTypes().find(type => type.id === 'Task') ?? this.activeTypes()[0];
    return {
      item: null,
      fields: {
        title: '', description: '', status: 'To do', priority: 'Medium', type: type.id, parentId,
        customValues: applyDefaults(type, {}),
      },
      position,
    };
  }

  addFromTable(trigger: HTMLButtonElement): void {
    this.openEditor(this.newItemSession(this.tableItemPosition('')));
    this.focusBeforeEditor = trigger;
  }

  private tableItemPosition(parentId: string): Point {
    const items = this.items();
    const parent = items.find(item => item.id === parentId);
    if (parent) return positionBelow(parent, items);
    if (!items.length) return { x: 0, y: 0 };
    const { x, y, width } = this.bounds();
    return { x: x + width + 24, y };
  }

  addChild(parent: WorkItem): void {
    this.openEditor(this.newItemSession(positionBelow(parent, this.items()), parent.id));
  }

  edit(item: WorkItem): void {
    this.openEditor({ item, fields: item, position: item });
  }

  saveTitle(node: WorkItem, input: HTMLInputElement): void {
    const title = input.value.trim() || node.title;
    input.value = title;
    this.saveCanvasField(node.id, 'title', title);
  }

  cancelTitle(event: Event, input: HTMLInputElement, title: string): void {
    event.stopPropagation();
    input.value = title;
    input.blur();
  }

  changeType(node: WorkItem, select: HTMLSelectElement): void {
    this.saveCanvasField(node.id, 'type', select.value);
    // The editor may still be collecting required fields, so show the type that is saved.
    select.value = this.items().find(item => item.id === node.id)?.type ?? node.type;
  }

  saveCanvasField<K extends keyof CanvasFields>(id: string, key: K, value: CanvasFields[K]): void {
    const item = this.items().find(candidate => candidate.id === id);
    if (!item || item[key] === value) return;
    const fields = { ...item, [key]: value };
    if (key === 'type') {
      const type = this.activeTypes().find(type => type.id === value);
      if (!type) return;
      fields.customValues = applyDefaults(type, item.customValues);
      if (needsFieldInput(type, fields.customValues)) {
        this.openEditor({ item, fields, position: item });
        return;
      }
    }
    this.store.save(item, fields, item);
  }

  closeEditor(restoreFocus = true): void {
    this.editor.set(null);
    const previous = restoreFocus ? this.focusBeforeEditor : undefined;
    requestAnimationFrame(() => {
      if (this.editor()) return;
      const fallback = this.tableHeading()?.nativeElement ?? this.viewport()?.nativeElement;
      (previous?.isConnected ? previous : fallback)?.focus({ preventScroll: true });
    });
  }

  save(fields: ItemFields): void {
    const session = this.editor();
    if (!session) return;
    const position = this.showTable && !session.item ? this.tableItemPosition(fields.parentId) : session.position;
    this.store.save(session.item, fields, position);
    this.closeEditor(this.showTable || Boolean(session.item));
    if (!this.showTable && !session.item) this.reveal(position);
  }

  revealFocusedNode(event: FocusEvent, item: WorkItem): void {
    if (event.target instanceof HTMLElement && event.target.matches(':focus-visible')) this.reveal(item);
  }

  private reveal(position: Point): void {
    const { width, height } = this.size();
    this.view.update(view => {
      const left = position.x * view.scale + view.x;
      const top = position.y * view.scale + view.y;
      if (left >= 12 && top >= 12 && left + CARD_WIDTH * view.scale <= width - 12
        && top + CARD_HEIGHT * view.scale <= height - 68) return view;
      return {
        ...view,
        x: (width - CARD_WIDTH * view.scale) / 2 - position.x * view.scale,
        y: (height - CARD_HEIGHT * view.scale) / 2 - position.y * view.scale,
      };
    });
  }

  deleteItem(): void {
    const item = this.editor()?.item;
    if (item) this.store.remove(item);
    this.closeEditor();
  }

  moveNodeByKey(event: KeyboardEvent, id: string): void {
    const direction = ARROW_DIRECTIONS[event.key];
    const item = this.items().find(candidate => candidate.id === id);
    if (!direction || !item || this.gesture || this.linkGesture) return;
    event.preventDefault();
    const step = event.shiftKey ? 48 : 12;
    const position = { x: item.x + direction.x * step, y: item.y + direction.y * step };
    this.store.move(id, position);
    this.reveal(position);
  }

  activateOutput(event: MouseEvent, parent: WorkItem): void {
    // Pointer input is handled on release. Native keyboard and assistive clicks have no click count.
    if (event.detail === 0) this.toggleLink(parent.id);
  }

  beginLink(event: PointerEvent, parent: WorkItem, port: HTMLButtonElement): void {
    if (event.button !== 0 || !event.isPrimary || this.linkGesture || this.gesture || this.touches.size) return;
    this.linkGesture = { pointerId: event.pointerId, parentId: parent.id, start: this.viewportPoint(event) };
    port.setPointerCapture(event.pointerId);
  }

  moveLink(event: PointerEvent): void {
    const gesture = this.linkGesture;
    if (gesture?.pointerId !== event.pointerId) return;
    const point = this.viewportPoint(event);
    if (!this.linkPoint() && Math.hypot(point.x - gesture.start.x, point.y - gesture.start.y) < 5) return;
    if (this.linkFrom() !== gesture.parentId) this.selectLink(gesture.parentId);
    const { x, y, scale } = this.view();
    this.linkPoint.set({ x: (point.x - x) / scale, y: (point.y - y) / scale });
  }

  endLink(event: PointerEvent): void {
    const gesture = this.linkGesture;
    if (gesture?.pointerId !== event.pointerId) return;
    const dragged = this.linkPoint() !== null;
    this.linkGesture = undefined;
    this.linkPoint.set(null);
    if (!dragged) {
      this.toggleLink(gesture.parentId);
      return;
    }
    const childId = document.elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>('[data-link-input]')?.dataset['linkInput'];
    if (childId) this.connectTo(childId);
    else this.cancelLink();
  }

  cancelLinkGesture(event: PointerEvent): void {
    if (this.linkGesture?.pointerId === event.pointerId) this.cancelLink();
  }

  connectTo(childId: string): void {
    const parentId = this.linkFrom();
    if (!parentId) return;
    if (!this.store.setParent(childId, parentId)) {
      this.linkMessage.set('Choose another child. A link cannot create a cycle.');
      return;
    }
    this.cancelLink();
    this.linkMessage.set('Parent and child linked.');
  }

  activateInput(child: WorkItem): void {
    if (this.linkFrom()) {
      this.connectTo(child.id);
      return;
    }
    if (!child.parentId || this.selectedLink() === child.id) {
      this.cancelLink();
      return;
    }
    this.selectedLink.set(child.id);
    this.linkMessage.set('Parent link selected.');
  }

  removeSelectedLink(): void {
    const childId = this.selectedLink();
    if (!childId || !this.store.setParent(childId, '')) return;
    this.cancelLink();
    this.linkMessage.set('Parent link removed.');
    this.viewport()?.nativeElement.focus({ preventScroll: true });
  }

  private selectLink(parentId: string): void {
    this.selectedLink.set(null);
    this.linkFrom.set(parentId);
    this.linkMessage.set('Select the top dot of the child card.');
  }

  private toggleLink(parentId: string): void {
    if (this.linkFrom() === parentId) this.cancelLink();
    else this.selectLink(parentId);
  }

  private cancelLink(): void {
    this.linkGesture = undefined;
    this.linkPoint.set(null);
    this.linkFrom.set(null);
    this.selectedLink.set(null);
    this.linkMessage.set('');
  }

  beginGesture(event: PointerEvent): void {
    if (event.button !== 0 || this.linkGesture || !(event.target instanceof Element)) return;
    if (event.target.closest('[data-canvas-control]')) return;
    const point = this.viewportPoint(event);
    const viewport = this.viewport()!.nativeElement;
    if (event.pointerType === 'touch') {
      if (this.gesture && !this.touches.has(this.gesture.pointerId)) return;
      this.touches.set(event.pointerId, point);
      if (this.touches.size > 1) {
        this.resetGesture();
        // Route releases to the canvas so a pinch that started on a node cannot activate it.
        for (const pointerId of this.touches.keys()) viewport.setPointerCapture(pointerId);
        return;
      }
    } else if (!event.isPrimary || this.touches.size) {
      return;
    }
    const id = event.target.closest<HTMLElement>('[data-node-id]')?.dataset['nodeId'];
    const item = this.items().find(candidate => candidate.id === id);
    this.gesture = { pointerId: event.pointerId, start: point, view: this.view(), item, moved: false };
    if (!item) viewport.setPointerCapture(event.pointerId);
  }

  moveGesture(event: PointerEvent): void {
    const isTrackedTouch = this.touches.has(event.pointerId);
    if (isTrackedTouch && this.touches.size > 1) {
      this.movePinch(event);
      return;
    }
    const gesture = this.gesture;
    if (!isTrackedTouch && gesture?.pointerId !== event.pointerId) return;
    const point = this.viewportPoint(event);
    if (isTrackedTouch) this.touches.set(event.pointerId, point);
    if (gesture?.pointerId !== event.pointerId) return;
    const dx = point.x - gesture.start.x;
    const dy = point.y - gesture.start.y;
    if (!gesture.moved && Math.hypot(dx, dy) < 5) return;
    if (!gesture.moved) {
      this.viewport()!.nativeElement.setPointerCapture(event.pointerId);
      gesture.moved = true;
      this.dragging.set(true);
    }
    if (gesture.item) {
      this.preview.set({
        id: gesture.item.id,
        x: gesture.item.x + dx / gesture.view.scale,
        y: gesture.item.y + dy / gesture.view.scale,
      });
      return;
    }
    this.view.set({ ...gesture.view, x: gesture.view.x + dx, y: gesture.view.y + dy });
  }

  private movePinch(event: PointerEvent): void {
    const [previousA, previousB] = this.touches.values();
    this.touches.set(event.pointerId, this.viewportPoint(event));
    const [nextA, nextB] = this.touches.values();
    if (previousA === nextA && previousB === nextB) return;

    const previousDistance = Math.max(1, Math.hypot(previousA.x - previousB.x, previousA.y - previousB.y));
    const nextDistance = Math.max(1, Math.hypot(nextA.x - nextB.x, nextA.y - nextB.y));
    this.zoom(
      nextDistance / previousDistance,
      { x: (nextA.x + nextB.x) / 2, y: (nextA.y + nextB.y) / 2 },
      { x: (previousA.x + previousB.x) / 2, y: (previousA.y + previousB.y) / 2 },
    );
  }

  endGesture(event: PointerEvent): void {
    const gesture = this.gesture;
    if (gesture?.pointerId === event.pointerId) {
      const preview = this.preview();
      if (preview) this.store.move(preview.id, { x: preview.x, y: preview.y });
      if (!gesture.moved) {
        if (this.linkFrom() || this.selectedLink()) this.cancelLink();
        else if (!gesture.item && this.placing()) this.placeAt(this.viewportPoint(event));
      }
    }
    this.clearGesture(event);
  }

  clearGesture(event: PointerEvent): void {
    // A node can lose its implicit touch capture when the canvas takes over.
    if (event.type === 'lostpointercapture' && event.target !== event.currentTarget) return;
    this.touches.delete(event.pointerId);
    if (this.gesture?.pointerId === event.pointerId) this.resetGesture();
  }

  private resetGesture(): void {
    this.gesture = undefined;
    this.preview.set(null);
    this.dragging.set(false);
  }

  canvasKey(event: KeyboardEvent): void {
    if (event.key === 'Escape' && (this.linkFrom() || this.selectedLink())) {
      event.preventDefault();
      this.cancelLink();
      return;
    }
    if (event.key === 'Escape' && this.placing()) {
      event.preventDefault();
      this.togglePlacement();
      return;
    }
    if (event.target !== this.viewport()!.nativeElement) return;
    if (event.key === 'Enter' && this.placing()) {
      this.placeInCenter();
      return;
    }
    const direction = ARROW_DIRECTIONS[event.key];
    if (!direction) return;
    event.preventDefault();
    this.view.update(view => ({ ...view, x: view.x - direction.x * 48, y: view.y - direction.y * 48 }));
  }
}
