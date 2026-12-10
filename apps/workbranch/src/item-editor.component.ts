import { ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { toFormSignal } from '@accelerate/angular/forms';
import { createForm, type FormErrors } from '@accelerate/ui/forms';
import { LucideDynamicIcon, LucideTrash as Trash, LucideX as X } from '@lucide/angular';
import { displayId, PRIORITIES, STATUSES } from './board';
import type { ItemFields, WorkItem } from './board';
import { CustomFieldControlComponent } from './custom-field-control.component';
import { applyDefaults, customFieldErrors, visibleFields } from './work-item-types';
import type { WorkItemType } from './work-item-types';

export interface EditorSession {
  item: WorkItem | null;
  fields: ItemFields;
  position: { x: number; y: number };
}

@Component({
  selector: 'app-item-editor',
  imports: [LucideDynamicIcon, CustomFieldControlComponent, NgTemplateOutlet],
  templateUrl: './item-editor.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ItemEditorComponent {
  readonly session = input.required<EditorSession>();
  readonly types = input.required<WorkItemType[]>();
  readonly parents = input.required<WorkItem[]>();
  readonly childCount = input.required<number>();
  readonly inline = input(false);
  readonly saved = output<ItemFields>();
  readonly dismissed = output<void>();
  readonly deleted = output<void>();
  readonly confirmDelete = signal(false);
  readonly submitted = signal(false);
  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly destroyRef = inject(DestroyRef);
  readonly icons = { Trash, X };
  readonly availableTypes = computed(() => this.types().filter(type => !type.archived || this.session().item?.type === type.id));
  readonly selectedType = computed(() => this.types().find(type => type.id === this.form().values.type));
  readonly customFields = computed(() => visibleFields(this.selectedType()));
  readonly fieldErrors = computed(() => customFieldErrors(this.selectedType(), this.form().values.customValues));
  readonly statuses = STATUSES;
  readonly priorities = PRIORITIES;
  readonly displayId = displayId;

  private createController() {
    const { fields: initial, item } = this.session();
    const type = this.types().find(type => type.id === initial.type);
    const values = item ? initial : { ...initial, customValues: applyDefaults(type, initial.customValues) };
    return createForm<ItemFields>(values, fields => {
      const errors: FormErrors<ItemFields> = {};
      if (!fields.title.trim()) errors.title = 'Enter a title for this item.';
      const type = this.types().find(type => type.id === fields.type);
      if (Object.keys(customFieldErrors(type, fields.customValues)).length) {
        errors.customValues = 'Check the custom fields.';
      }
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
    if (this.inline()) this.host.nativeElement.querySelector<HTMLInputElement>('#item-title')?.focus({ preventScroll: true });
    else this.dialog()?.nativeElement.showModal();
  }

  set<K extends Exclude<keyof ItemFields, 'customValues'>>(key: K, value: ItemFields[K]): void {
    this.controller.set(key, value);
  }

  selectType(id: string): void {
    if (id !== this.session().item?.type) {
      const type = this.availableTypes().find(type => type.id === id);
      this.controller.set('customValues', applyDefaults(type, this.form().values.customValues));
    }
    this.controller.set('type', id);
  }

  setCustomValue(id: string, value: string): void {
    this.controller.set('customValues', { ...this.form().values.customValues, [id]: value });
  }

  save(event: SubmitEvent): void {
    event.preventDefault();
    this.submitted.set(true);
    const { valid, values } = this.form();
    if (valid) {
      const customValues = { ...this.session().item?.customValues };
      for (const field of this.customFields()) {
        const value = values.customValues[field.id];
        if (value !== undefined) customValues[field.id] = value;
      }
      this.saved.emit({ ...values, customValues });
    } else {
      const id = this.form().errors.title ? 'item-title' : 'item-field-' + Object.keys(this.fieldErrors())[0];
      this.host.nativeElement.querySelector<HTMLElement>('#' + id)?.focus();
    }
  }
}
