import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { LucideCrosshair as Crosshair, LucideGitBranch as GitBranch, LucideLocateFixed as LocateFixed, LucideDynamicIcon, LucideMaximize as Maximize, LucideMinus as Minus, LucidePlus as Plus, LucideX as X } from '@lucide/angular';
import { ActivatedRoute, Router } from '@angular/router';
import { WorkItemsTableComponent } from './work-items-table.component';
import { BoardStore } from './board-store';
import { CARD_HEIGHT, CARD_WIDTH, connector, displayId, parentOptions, positionBelow, STATUSES } from './board';
import type { ItemFields, Point, WorkItem } from './board';
import { ItemEditorComponent } from './item-editor.component';
import type { EditorSession } from './item-editor.component';
import { NodeCardComponent } from './node-card.component';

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
  imports: [LucideDynamicIcon, ItemEditorComponent, NodeCardComponent, WorkItemsTableComponent],
  templateUrl: './app.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {
  private readonly store = inject(BoardStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly viewport = viewChild<ElementRef<HTMLElement>>('viewport');
  private readonly tableHeading = viewChild<ElementRef<HTMLElement>>('tableHeading');
  private readonly table = viewChild(WorkItemsTableComponent);
  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });
  private readonly draft = signal<EditorSession | null>(null);
  readonly showTable = this.route.snapshot.data['showTable'] === true;
  private gesture?: Gesture;
  private focusBeforeEditor?: HTMLElement;
  readonly view = signal<View>({ x: 0, y: 0, scale: 1 });
  readonly size = signal({ width: 0, height: 0 });
  readonly dragging = signal(false);
  readonly preview = signal<(Point & { id: string }) | null>(null);
  readonly placing = signal(false);
  readonly items = computed(() => this.store.board().items);
  private readonly itemId = computed(() => this.params().get('item'));
  private readonly linkedItem = computed(() => this.items().find(item => item.id === this.itemId()));
  readonly focusedItem = computed(() => {
    const id = this.showTable ? null : this.params().get('focus');
    return this.items().find(item => item.id === id);
  });
  readonly missingItem = computed(() => {
    const id = this.itemId() ?? (!this.showTable ? this.params().get('focus') : null);
    return id !== null && !this.items().some(item => item.id === id);
  });
  readonly editor = computed<EditorSession | null>(() => {
    const item = this.linkedItem();
    return item ? { item, fields: item, position: item } : this.draft();
  });
  readonly editorSessions = computed(() => {
    const session = this.editor();
    return session ? [session] : [];
  });
  readonly types = computed(() => this.store.board().types);
  readonly typesById = computed(() => new Map(this.types().map(type => [type.id, type])));
  readonly nodes = computed(() => {
    const preview = this.preview();
    return this.items().map(item => preview?.id === item.id ? { ...item, ...preview } : item);
  });
  readonly parents = computed(() => parentOptions(this.items(), this.editor()?.item?.id ?? 'new'));
  readonly childCount = computed(() => this.items().filter(item => item.parentId === this.editor()?.item?.id).length);
  readonly done = computed(() => this.items().filter(item => item.status === 'Done').length);
  readonly progress = computed(() => Math.round(this.done() / (this.items().length || 1) * 100));
  readonly zoomPercent = computed(() => Math.round(this.view().scale * 100));
  readonly edges = computed(() => {
    const byId = new Map(this.nodes().map(item => [item.id, item]));
    return this.nodes().flatMap(item => {
      const parent = byId.get(item.parentId);
      return parent ? [{ id: item.id, color: this.typesById().get(parent.type)?.color ?? 'Task', path: connector(parent, item) }] : [];
    });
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
  readonly overview = computed(() => {
    const { x, y, width, height } = this.bounds();
    return `${x - 35} ${y - 35} ${width + 70} ${height + 70}`;
  });
  readonly icons = { Crosshair, GitBranch, LocateFixed, Maximize, Minus, Plus, X };
  readonly statuses = STATUSES;
  readonly cardWidth = CARD_WIDTH;
  readonly cardHeight = CARD_HEIGHT;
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
        this.revealLinkedCanvasItem();
      } else {
        this.view.update(view => ({
          ...view,
          x: view.x + (width - previous.width) / 2,
          y: view.y + (height - previous.height) / 2,
        }));
      }
    });
    observer.observe(viewport);
    let frame = 0;
    const subscription = this.route.queryParamMap.subscribe(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => this.revealLinkedCanvasItem());
    });
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      this.zoom(Math.exp(-event.deltaY * 0.002), this.viewportPoint(event));
    };
    viewport.addEventListener('wheel', wheel, { passive: false });
    this.destroyRef.onDestroy(() => {
      observer.disconnect();
      subscription.unsubscribe();
      cancelAnimationFrame(frame);
      viewport.removeEventListener('wheel', wheel);
    });
  }

  fit(minimum = 0.15): void {
    const { width, height } = this.size();
    if (!width) return;
    const bounds = this.bounds();
    const scale = Math.max(minimum, Math.min(1.04, (width - 50) / bounds.width, (height - 124) / bounds.height));
    this.view.set({
      x: (width - bounds.width * scale) / 2 - bounds.x * scale,
      y: Math.max(22, (height - bounds.height * scale) / 2 - 18) - bounds.y * scale,
      scale,
    });
  }

  zoom(factor: number, at = this.viewCenter()): void {
    this.view.update(view => {
      const scale = Math.min(2, Math.max(0.15, view.scale * factor));
      return {
        x: at.x - (at.x - view.x) * scale / view.scale,
        y: at.y - (at.y - view.y) * scale / view.scale,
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
    this.newItem({ x: (point.x - x) / scale - CARD_WIDTH / 2, y: (point.y - y) / scale - CARD_HEIGHT / 2 });
  }

  placeInCenter(): void {
    this.placeAt(this.viewCenter());
  }

  togglePlacement(): void {
    this.placing.update(placing => !placing);
    if (this.placing()) this.viewport()!.nativeElement.focus({ preventScroll: true });
  }

  private openEditor(session: EditorSession): void {
    this.rememberEditorTrigger();
    this.placing.set(false);
    this.draft.set(session);
  }

  private rememberEditorTrigger(): void {
    this.focusBeforeEditor = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
  }

  private newItem(position: Point | null, parentId = '', preferredType?: string): void {
    const types = this.types().filter(type => !type.archived);
    const type = types.find(type => type.id === preferredType) ?? types.find(type => type.id === 'Task') ?? types[0];
    this.openEditor({
      item: null,
      fields: { title: '', description: '', status: 'To do', priority: 'Medium', type: type.id, parentId, customValues: {} },
      position,
    });
  }

  createFromTable(): void {
    this.newItem(null, '', this.table()?.view().type);
  }

  addChild(parent: WorkItem): void {
    this.newItem(positionBelow(parent, this.items()), parent.id);
  }

  edit(item: WorkItem): void {
    if (this.placing()) {
      this.addChild(item);
      return;
    }
    this.rememberEditorTrigger();
    void this.router.navigate([], {
      relativeTo: this.route, queryParams: { item: item.id }, queryParamsHandling: 'merge', replaceUrl: true,
    });
  }

  async closeEditor(restoreFocus = true): Promise<void> {
    this.draft.set(null);
    if (this.itemId()) {
      await this.router.navigate([], {
        relativeTo: this.route, queryParams: { item: null }, queryParamsHandling: 'merge', replaceUrl: true,
      });
    }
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
    const position = session.position ?? this.tableItemPosition(fields.parentId);
    this.store.save(session.item, fields, position);
    void this.closeEditor(Boolean(session.item) || this.showTable);
    if (!session.item && !this.showTable) this.reveal(position);
  }

  private tableItemPosition(parentId: string): Point {
    const parent = this.items().find(item => item.id === parentId);
    if (parent) return positionBelow(parent, this.items());
    if (!this.items().length) return { x: 0, y: 0 };
    const { x, y, width } = this.bounds();
    return { x: x + width + 24, y };
  }

  private revealLinkedCanvasItem(): void {
    const viewport = this.viewport()?.nativeElement;
    const focused = this.focusedItem();
    const item = this.linkedItem() ?? focused;
    if (!viewport || !item || !this.size().width) return;
    this.reveal(item, !!focused);
    if (focused && !this.editor()) {
      viewport.querySelector<HTMLButtonElement>(`[data-node-id="${CSS.escape(focused.id)}"]`)?.focus({ preventScroll: true });
    }
  }

  revealFocusedNode(event: FocusEvent, item: WorkItem): void {
    if (event.target instanceof HTMLElement && event.target.matches(':focus-visible')) this.reveal(item);
  }

  private reveal(position: Point, center = false): void {
    const { width, height } = this.size();
    this.view.update(view => {
      const left = position.x * view.scale + view.x;
      const top = position.y * view.scale + view.y;
      if (!center && left >= 12 && top >= 12 && left + CARD_WIDTH * view.scale <= width - 12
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
    void this.closeEditor();
  }

  beginGesture(event: PointerEvent): void {
    if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return;
    if (event.target.closest('[data-canvas-control]')) return;
    const id = event.target.closest<HTMLElement>('[data-node-id]')?.dataset['nodeId'];
    const item = this.items().find(candidate => candidate.id === id);
    this.gesture = { pointerId: event.pointerId, start: this.viewportPoint(event), view: this.view(), item, moved: false };
    if (!item) this.viewport()!.nativeElement.setPointerCapture(event.pointerId);
  }

  moveGesture(event: PointerEvent): void {
    const gesture = this.gesture;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const point = this.viewportPoint(event);
    const dx = point.x - gesture.start.x;
    const dy = point.y - gesture.start.y;
    if (!gesture.moved && Math.hypot(dx, dy) < 5) return;
    if (gesture.item && this.placing()) return;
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

  endGesture(event: PointerEvent): void {
    const gesture = this.gesture;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const preview = this.preview();
    if (preview) this.store.move(preview.id, { x: preview.x, y: preview.y });
    if (!gesture.moved && !gesture.item && this.placing()) this.placeAt(this.viewportPoint(event));
    this.clearGesture(event);
  }

  clearGesture(event: PointerEvent): void {
    if (this.gesture?.pointerId !== event.pointerId) return;
    this.gesture = undefined;
    this.preview.set(null);
    this.dragging.set(false);
  }

  canvasKey(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.placing()) {
      this.placing.set(false);
      return;
    }
    if (event.target !== this.viewport()!.nativeElement) return;
    if (event.key === 'Enter' && this.placing()) {
      this.placeInCenter();
      return;
    }
    const pan: Record<string, Point> = {
      ArrowUp: { x: 0, y: 48 }, ArrowDown: { x: 0, y: -48 },
      ArrowLeft: { x: 48, y: 0 }, ArrowRight: { x: -48, y: 0 },
    };
    const move = pan[event.key];
    if (!move) return;
    event.preventDefault();
    this.view.update(view => ({ ...view, x: view.x + move.x, y: view.y + move.y }));
  }
}
