import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, signal, viewChild } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { createDataTable } from '../../../packages/ui/src/data-table';
import { SlideOutComponent } from './slide-out.component';
import { BoardStore } from './board-store';
import { CustomFieldControlComponent } from './custom-field-control.component';
import { TYPE_ICONS, type TypeIcon } from './icons';
import { FIELD_KINDS, TYPE_COLORS } from './work-item-types';
import type { FieldDefinition, TypeColor, WorkItemType } from './work-item-types';

@Component({
  selector: 'app-work-item-types',
  host: { class: 'workspace-route' },
  imports: [CustomFieldControlComponent, LucideDynamicIcon, SlideOutComponent],
  templateUrl: './work-item-types.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkItemTypesComponent {
  private readonly store = inject(BoardStore);
  readonly types = computed(() => this.store.board().types);
  readonly draft = signal<WorkItemType>(this.types()[0]);
  readonly editing = signal(false);
  private initialDraft = this.draft();
  protected editorTrigger?: HTMLElement;
  private readonly tableHost = viewChild<ElementRef<HTMLElement>>('typeTable');
  private readonly addButton = viewChild<ElementRef<HTMLButtonElement>>('addType');
  private readonly renderTable = createDataTable({ hideCaption: true });
  readonly savedType = computed(() => this.types().find(type => type.id === this.draft().id));
  readonly savedFieldIds = computed(() => new Set(this.savedType()?.fields.map(field => field.id)));
  readonly dirty = computed(() => this.draft() !== this.savedType());
  readonly error = signal('');
  readonly notice = signal('');
  readonly kinds = Object.keys(FIELD_KINDS) as FieldDefinition['kind'][];
  readonly kindLabels = FIELD_KINDS;
  readonly colors = TYPE_COLORS;
  readonly colorIds = Object.keys(TYPE_COLORS) as TypeColor[];
  readonly typeIcons = TYPE_ICONS;
  readonly iconIds = Object.keys(TYPE_ICONS) as TypeIcon[];
  readonly builtInIconLabels: Partial<Record<TypeIcon, string>> = {
    Milestone: 'Flag', Epic: 'Layers', Task: 'Task list', Bug: 'Bug',
  };

  constructor() {
    effect(() => {
      const host = this.tableHost()?.nativeElement;
      if (!host) return;
      const rows = this.types().map(type => {
        const edit = host.ownerDocument.createElement('button');
        edit.type = 'button';
        edit.className = 'work-item-title';
        edit.textContent = type.name;
        edit.addEventListener('click', () => this.open(type, edit));
        return [edit, type.description, type.archived ? 'Archived' : 'Active', String(type.fields.length)];
      });
      host.replaceChildren(this.renderTable('Work item types', ['Type', 'Description', 'Status', 'Custom fields'], rows));
    });
  }

  create(trigger: HTMLElement): void {
    this.open({
      id: crypto.randomUUID(), name: '', description: '', color: 'Task', icon: 'Task',
      archived: false, fields: [],
    }, trigger);
  }

  confirmSwitch(): boolean {
    return !this.editing() || this.draft() === this.initialDraft
      || window.confirm('Discard unsaved changes to this work item type?');
  }

  dismiss(): void {
    if (this.confirmSwitch()) this.editing.set(false);
  }

  private open(type: WorkItemType, trigger: HTMLElement): void {
    if (!this.confirmSwitch()) return;
    this.editorTrigger = trigger;
    this.initialDraft = type;
    this.draft.set(type);
    this.error.set('');
    this.notice.set('');
    this.editing.set(true);
  }

  patch(changes: Partial<WorkItemType>): void {
    this.draft.update(draft => ({ ...draft, ...changes }));
    this.error.set('');
  }

  addField(): void {
    const field: FieldDefinition = {
      id: crypto.randomUUID(), name: '', kind: 'text', help: '', defaultValue: '', options: [],
      required: false, hidden: false,
    };
    this.patch({ fields: [...this.draft().fields, field] });
  }

  updateField(id: string, changes: Partial<FieldDefinition>): void {
    this.patch({ fields: this.draft().fields.map(field => field.id === id ? { ...field, ...changes } : field) });
  }

  setOptions(field: FieldDefinition, text: string): void {
    const options = text.split('\n').map(option => option.trim()).filter(Boolean);
    this.updateField(field.id, {
      options,
      defaultValue: options.includes(field.defaultValue) ? field.defaultValue : '',
    });
  }

  moveField(index: number, direction: number): void {
    const fields = [...this.draft().fields];
    const target = index + direction;
    [fields[index], fields[target]] = [fields[target], fields[index]];
    this.patch({ fields });
  }

  removeDraftField(id: string): void {
    this.patch({ fields: this.draft().fields.filter(field => field.id !== id) });
  }

  save(): void {
    const draft = this.draft();
    const type = {
      ...draft,
      name: draft.name.trim(),
      description: draft.description.trim(),
      fields: draft.fields.map(field => ({ ...field, name: field.name.trim(), help: field.help.trim() })),
    };
    const error = this.store.saveType(type);
    this.error.set(error);
    if (error) return;
    this.draft.set(type);
    this.editing.set(false);
    this.notice.set(`Saved ${type.name}.`);
    requestAnimationFrame(() => this.addButton()?.nativeElement.focus());
  }
}
