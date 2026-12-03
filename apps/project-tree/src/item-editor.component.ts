import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { toFormSignal } from '@accelerate/angular/forms';
import { createForm, type FormErrors } from '@accelerate/ui/forms';
import { LucideDynamicIcon, LucideTrash as Trash, LucideX as X } from '@lucide/angular';
import { displayId, ITEM_TYPES, PRIORITIES, STATUSES } from './board';
import type { ItemFields, WorkItem } from './board';
import { TYPE_ICONS } from './icons';

export interface EditorSession {
  item: WorkItem | null;
  fields: ItemFields;
  position: { x: number; y: number };
}

@Component({
  selector: 'app-item-editor',
  imports: [LucideDynamicIcon],
  templateUrl: './item-editor.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ItemEditorComponent {
  readonly session = input.required<EditorSession>();
  readonly parents = input.required<WorkItem[]>();
  readonly childCount = input.required<number>();
  readonly saved = output<ItemFields>();
  readonly dismissed = output<void>();
  readonly deleted = output<void>();
  readonly confirmDelete = signal(false);
  readonly submitted = signal(false);
  readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  readonly destroyRef = inject(DestroyRef);
  readonly icons = { Trash, X };
  readonly typeIcons = TYPE_ICONS;
  readonly types = ITEM_TYPES;
  readonly statuses = STATUSES;
  readonly priorities = PRIORITIES;
  readonly displayId = displayId;

  private createController() {
    return createForm<ItemFields>(this.session().fields, fields => {
      const errors: FormErrors<ItemFields> = {};
      if (!fields.title.trim()) errors.title = 'Enter a title for this item.';
      return errors;
    });
  }

  private controller!: ReturnType<ItemEditorComponent['createController']>;
  form!: ReturnType<typeof toFormSignal<ItemFields>>;

  ngOnInit(): void {
    this.controller = this.createController();
    this.form = toFormSignal(this.controller, this.destroyRef);
  }

  ngAfterViewInit(): void {
    this.dialog().nativeElement.showModal();
  }

  set<K extends keyof ItemFields>(key: K, value: string): void {
    this.controller.set(key, value as ItemFields[K]);
  }

  save(event: SubmitEvent): void {
    event.preventDefault();
    this.submitted.set(true);
    const { valid, values } = this.form();
    if (valid) this.saved.emit(values);
    else this.dialog().nativeElement.querySelector<HTMLInputElement>('#item-title')?.focus();
  }
}
