import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { LucideCrosshair as Crosshair, LucideExternalLink as ExternalLink, LucideGitBranch as GitBranch, LucideDynamicIcon, LucideMaximize as Maximize, LucideMinus as Minus, LucidePlus as Plus, LucideSave as Save, LucideX as X } from '@lucide/angular';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { WorkItemsTableComponent } from './work-items-table.component';
import { AzureApiError, AzureWorkspace, type AzureDetailField, type AzureItemDetails } from './azure-workspace';
import { AzureAssigneeComponent } from './azure-assignee.component';
import { AzureTagsComponent, splitAzureTags } from './azure-tags.component';
import { BoardStore } from './board-store';
import { CARD_HEIGHT, CARD_WIDTH, connector, displayId, parentOptions, positionBelow } from './board';
import type { ItemFields, Point, WorkItem } from './board';
import { TYPE_ICONS } from './icons';
import { ItemEditorComponent } from './item-editor.component';
import type { EditorSession } from './item-editor.component';

interface View extends Point { scale: number }

interface Gesture {
  pointerId: number;
  start: Point;
  view: View;
  item: WorkItem | undefined;
  moved: boolean;
}

const DETAIL_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'planning', label: 'Planning' },
  { id: 'history', label: 'History' },
  { id: 'custom', label: 'Custom fields' },
  { id: 'other', label: 'Other fields' },
] as const;
type DetailTab = typeof DETAIL_TABS[number]['id'];

const OVERVIEW_ORDER = new Map([
  'System.Title', 'System.Description', 'System.AssignedTo', 'System.State', 'System.WorkItemType', 'System.Tags',
].map((referenceName, index) => [referenceName, index]));
const PLANNING_FIELDS = new Set([
  'System.AreaPath', 'System.IterationPath', 'System.BoardColumn', 'System.BoardColumnDone', 'System.BoardLane',
  'Microsoft.VSTS.Common.Priority', 'Microsoft.VSTS.Common.Severity', 'Microsoft.VSTS.Common.StackRank',
  'Microsoft.VSTS.Common.BacklogPriority', 'Microsoft.VSTS.Common.ValueArea', 'Microsoft.VSTS.Common.BusinessValue',
]);

function detailTabFor(referenceName: string): DetailTab {
  if (OVERVIEW_ORDER.has(referenceName)) return 'overview';
  if (PLANNING_FIELDS.has(referenceName) || referenceName.startsWith('Microsoft.VSTS.Scheduling.')) return 'planning';
  if (/^(?:System|Microsoft[.]VSTS[.]Common)[.](?:(?:Created|Changed|Activated|Resolved|Closed|Authorized)(?:By|As|Date)|StateChangeDate|RevisedDate|History|Rev|CommentCount)$/.test(referenceName)) return 'history';
  if (!/^(?:System[.]|Microsoft[.]VSTS[.]|WEF_)/.test(referenceName)) return 'custom';
  return 'other';
}

@Component({
  selector: 'app-workspace',
  host: { class: 'workspace-route' },
  imports: [LucideDynamicIcon, AzureAssigneeComponent, AzureTagsComponent, ItemEditorComponent, WorkItemsTableComponent, RouterLink],
  templateUrl: './app.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {
  private readonly store = inject(BoardStore);
  readonly azure = inject(AzureWorkspace);
  private readonly detailDialog = viewChild<ElementRef<HTMLDialogElement>>('azureDialog');
  private readonly detailId = signal('');
  readonly detailItem = computed(() => this.azure.active() ? this.items().find(item => item.id === this.detailId()) : undefined);
  private readonly detailFields = signal<AzureDetailField[]>([]);
  private readonly selectedDetailTab = signal<DetailTab>('overview');
  readonly detailTabs = computed(() => {
    const groups = DETAIL_TABS.map(tab => ({ ...tab, fields: [] as AzureDetailField[] }));
    for (const field of this.detailFields()) {
      groups.find(tab => tab.id === detailTabFor(field.referenceName))!.fields.push(field);
    }
    groups[0].fields.sort((a, b) => OVERVIEW_ORDER.get(a.referenceName)! - OVERVIEW_ORDER.get(b.referenceName)!);
    return groups.filter(tab => tab.fields.length > 0);
  });
  readonly activeDetailTab = computed(() => {
    const selected = this.selectedDetailTab();
    return this.detailTabs().find(tab => tab.id === selected)?.id ?? this.detailTabs()[0]?.id;
  });
  readonly detailState = signal<'loading' | 'ready' | 'error'>('loading');
  private readonly detailRevision = signal<number | null>(null);
  private detailRequest = 0;
  readonly detailEditing = signal(false);
  readonly detailSaving = signal(false);
  readonly detailError = signal('');
  readonly detailReviewRequired = signal(false);
  readonly detailReviewed = signal(false);
  readonly detailDraft = signal<Record<string, string | null>>({});
  readonly detailDirty = computed(() => Object.keys(this.detailDraft()).length > 0);
  readonly detailCanEdit = computed(() => this.detailRevision() !== null &&
    this.azure.active() && this.detailFields().some(field => field.edit));
  private readonly destroyRef = inject(DestroyRef);
  private readonly viewport = viewChild<ElementRef<HTMLElement>>('viewport');
  private readonly tableHeading = viewChild<ElementRef<HTMLElement>>('tableHeading');
  readonly showTable = inject(ActivatedRoute).snapshot.data['showTable'] === true;
  private gesture?: Gesture;
  private readonly touches = new Map<number, Point>();
  private focusBeforeEditor?: HTMLElement;
  readonly view = signal<View>({ x: 0, y: 0, scale: 1 });
  readonly size = signal({ width: 0, height: 0 });
  readonly dragging = signal(false);
  readonly preview = signal<(Point & { id: string }) | null>(null);
  readonly placing = signal(false);
  readonly editor = signal<EditorSession | null>(null);
  private readonly board = computed(() => this.azure.active() ? this.azure.board() : this.store.board());
  readonly items = computed(() => this.board().items);
  readonly types = computed(() => this.board().types);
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
  readonly icons = { Crosshair, ExternalLink, GitBranch, Maximize, Minus, Plus, Save, X };
  readonly typeIcons = TYPE_ICONS;
  readonly displayId = displayId;

  constructor() {
    void this.azure.refresh();
    effect(() => {
      const dialog = this.detailDialog()?.nativeElement;
      if (dialog && !dialog.open) dialog.showModal();
    });
    let fitted = '';
    effect(() => {
      const scope = this.azure.scope();
      if (!scope) {
        fitted = '';
        return;
      }
      if (scope !== fitted && this.azure.lastRefresh() && this.size().width) {
        fitted = scope;
        this.fit();
      }
    });
  }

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

  fit(minimum = this.azure.active() ? 0.03 : 0.15): void {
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
      const scale = Math.min(2, Math.max(this.azure.active() ? 0.03 : 0.15, view.scale * factor));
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
    this.newItem({ x: (point.x - x) / scale - CARD_WIDTH / 2, y: (point.y - y) / scale - CARD_HEIGHT / 2 });
  }

  placeInCenter(): void {
    this.placeAt(this.viewCenter());
  }

  togglePlacement(): void {
    if (this.azure.active()) return;
    this.placing.update(placing => !placing);
    if (this.placing()) this.viewport()!.nativeElement.focus({ preventScroll: true });
  }

  private openEditor(session: EditorSession): void {
    this.focusBeforeEditor = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    this.placing.set(false);
    this.editor.set(session);
  }

  private newItem(position: Point, parentId = ''): void {
    if (this.azure.active()) return;
    const type = this.types().find(type => type.id === 'Task' && !type.archived)
      ?? this.types().find(type => !type.archived)!;
    this.openEditor({
      item: null,
      fields: { title: '', description: '', status: 'To do', priority: 'Medium', type: type.id, parentId, customValues: {} },
      position,
    });
  }

  addFromTable(trigger: HTMLButtonElement): void {
    this.newItem(this.tableItemPosition(''));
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
    this.newItem(positionBelow(parent, this.items()), parent.id);
  }

  edit(item: WorkItem): void {
    if (item.azure && this.azure.active()) {
      this.focusBeforeEditor = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
      this.detailId.set(item.id);
      this.detailFields.set([]);
      this.detailRevision.set(null);
      this.cancelDetailEdit();
      this.selectedDetailTab.set('overview');
      this.detailState.set('loading');
      void this.loadDetails(item);
      return;
    }
    if (this.placing()) {
      this.addChild(item);
      return;
    }
    const fields: ItemFields = {
      ...item, status: item.status as ItemFields['status'], priority: item.priority as ItemFields['priority'],
    };
    this.openEditor({ item, fields, position: item });
  }

  private async loadDetails(item: WorkItem): Promise<void> {
    const request = ++this.detailRequest;
    try {
      const details = await this.azure.details(item.id);
      if (this.detailRequest !== request || this.detailItem()?.id !== item.id) return;
      this.setDetails(item, details);
      this.detailState.set('ready');
    } catch {
      if (this.detailRequest === request && this.detailItem()?.id === item.id) this.detailState.set('error');
    }
  }

  private setDetails(item: WorkItem, details: AzureItemDetails): void {
    const fields = [...details.fields];
    const parentValue = item.parentId ? '#' + item.parentId : item.azure?.parentUnavailable ? 'Outside this view or unavailable' : null;
    const parentIndex = fields.findIndex(field => field.referenceName === 'System.Parent');
    if (parentValue && parentIndex === -1) {
      fields.push({ referenceName: 'System.Parent', label: 'Parent', value: parentValue });
    } else if (parentValue && fields[parentIndex]?.value === null) {
      fields[parentIndex] = { ...fields[parentIndex], value: parentValue };
    }
    this.detailRevision.set(details.revision);
    this.detailFields.set(fields);
  }

  beginDetailEdit(): void {
    if (this.detailCanEdit()) this.detailEditing.set(true);
  }

  cancelDetailEdit(): void {
    this.detailEditing.set(false);
    this.detailDraft.set({});
    this.detailError.set('');
    this.detailReviewRequired.set(false);
    this.detailReviewed.set(false);
  }

  detailInputValue(field: AzureDetailField): string {
    const changes = this.detailDraft();
    return (Object.hasOwn(changes, field.referenceName) ? changes[field.referenceName] : field.edit?.value) ?? '';
  }

  changeDetailTags(field: AzureDetailField, value: string): void {
    if (!field.edit || !this.detailCanEdit() || this.detailSaving()) return;
    this.beginDetailEdit();
    this.changeDetailField(field, value);
  }

  changeDetailField(field: AzureDetailField, input: string): void {
    const edit = field.edit;
    if (!edit) return;
    const value = input.trim() ? input : null;
    const unchanged = field.referenceName === 'System.Tags'
      ? splitAzureTags(value).join('; ') === splitAzureTags(edit.value).join('; ')
      : value === edit.value;
    this.detailDraft.update(current => {
      const next = { ...current };
      if (unchanged) delete next[field.referenceName];
      else next[field.referenceName] = value;
      return next;
    });
  }

  async saveDetailEdits(): Promise<void> {
    const item = this.detailItem();
    const revision = this.detailRevision();
    if (!item || revision === null || !this.detailEditing() || !this.detailDirty() || this.detailSaving() || this.detailReviewRequired()) return;
    this.detailSaving.set(true);
    this.detailError.set('');
    try {
      const changes = Object.entries(this.detailDraft()).map(([referenceName, value]) => ({ referenceName, value }));
      const details = await this.azure.saveDetails(item.id, revision, changes);
      if (this.detailItem()?.id !== item.id) return;
      this.setDetails(this.detailItem() ?? item, details);
      this.cancelDetailEdit();
    } catch (error) {
      if (this.detailItem()?.id !== item.id) return;
      this.detailError.set(error instanceof AzureApiError ? error.message : 'Workbranch could not confirm the save. Review the latest fields before trying again.');
      this.detailReviewRequired.set(!(error instanceof AzureApiError) ||
        ['azure_revision_conflict', 'azure_save_uncertain'].includes(error.code));
    } finally {
      this.detailSaving.set(false);
    }
  }

  async reviewLatestDetails(): Promise<void> {
    const item = this.detailItem();
    if (!item || this.detailSaving()) return;
    this.detailSaving.set(true);
    try {
      const details = await this.azure.details(item.id);
      if (this.detailItem()?.id !== item.id) return;
      const draft = this.detailDraft();
      const retained = details.fields.filter(field => field.edit && Object.hasOwn(draft, field.referenceName) &&
        draft[field.referenceName] !== field.edit.value);
      this.detailDraft.set(Object.fromEntries(retained.map(field => [field.referenceName, draft[field.referenceName]])));
      this.setDetails(item, details);
      this.detailError.set('');
      this.detailReviewRequired.set(false);
      this.detailReviewed.set(true);
    } catch {
      this.detailError.set('Workbranch could not load the latest fields. Try again.');
    } finally {
      this.detailSaving.set(false);
    }
  }

  selectDetailTab(tab: DetailTab): void {
    this.selectedDetailTab.set(tab);
  }

  moveDetailTab(event: KeyboardEvent, index: number, tabList: HTMLElement): void {
    const tabs = this.detailTabs();
    let next: number;
    switch (event.key) {
      case 'ArrowLeft': next = (index + tabs.length - 1) % tabs.length; break;
      case 'ArrowRight': next = (index + 1) % tabs.length; break;
      case 'Home': next = 0; break;
      case 'End': next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    this.selectDetailTab(tabs[next].id);
    tabList.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  }

  closeDetails(): void {
    if (this.detailSaving()) return;
    this.detailRequest++;
    this.cancelDetailEdit();
    this.detailDialog()?.nativeElement.close();
    this.detailId.set('');
    this.detailFields.set([]);
    const trigger = this.focusBeforeEditor;
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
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
    if (!session || this.azure.active()) return;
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
    if (item && !this.azure.active()) this.store.remove(item);
    this.closeEditor();
  }

  beginGesture(event: PointerEvent): void {
    if (event.button !== 0 || !(event.target instanceof Element)) return;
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
      if (preview) {
        const position = { x: preview.x, y: preview.y };
        if (this.azure.active()) this.azure.move(preview.id, position);
        else this.store.move(preview.id, position);
      }
      if (!gesture.moved && !gesture.item && this.placing()) this.placeAt(this.viewportPoint(event));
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
