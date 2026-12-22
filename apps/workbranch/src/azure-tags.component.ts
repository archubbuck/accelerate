import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { LucideDynamicIcon, LucidePlus, LucideX } from '@lucide/angular';
import { AzureWorkspace } from './azure-workspace';

function validTag(tag: string): boolean {
  return tag.length > 0 && Array.from(tag).length <= 400 && !/[,;\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(tag);
}

export function splitAzureTags(value: string | null | undefined): string[] {
  return [...new Set((value ?? '').split(';').map(tag => tag.trim()).filter(Boolean))];
}

@Component({
  selector: 'app-azure-tags',
  imports: [LucideDynamicIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="azure-tag-chips" role="list" aria-label="Work item tags">
      @for (tag of tags(); track tag) {
        <li class="azure-tag-chip">
          <span>{{ tag }}</span>
          @if (editable()) {
            <button type="button" class="azure-tag-action" [attr.aria-label]="'Remove tag ' + tag"
              [disabled]="disabled()" (click)="remove(tag)">
              <svg [lucideIcon]="removeIcon" [size]="13" aria-hidden="true" />
            </button>
          }
        </li>
      } @empty {
        @if (!editable()) { <li class="azure-tag-empty">Not set</li> }
      }
      @if (editable()) {
        <li>
          <button #addChip type="button" class="azure-tag-chip azure-tag-add" aria-label="Add tag" title="Add tag"
            [attr.aria-expanded]="adding()" [disabled]="disabled()" (click)="open()">
            <svg [lucideIcon]="addIcon" [size]="15" aria-hidden="true" />
          </button>
        </li>
      }
    </ul>
    @if (adding() && editable()) {
      <div class="azure-tag-editor">
        <input #tagInput type="text" class="acc-field-input" role="combobox" aria-autocomplete="list"
          aria-label="Search or create a tag" placeholder="Search or create a tag"
          autocomplete="off" [value]="draft()" [disabled]="disabled()"
          [attr.aria-expanded]="visibleOptions().length > 0"
          [attr.aria-controls]="visibleOptions().length ? 'azure-tag-options' : null"
          [attr.aria-activedescendant]="visibleOptions()[activeIndex()] ? 'azure-tag-option-' + activeIndex() : null"
          [attr.aria-invalid]="error() ? 'true' : null" [attr.aria-describedby]="error() ? 'azure-tag-error' : null"
          (focus)="focused.set(true)" (blur)="blur()" (input)="updateDraft($any($event.target).value)"
          (keydown)="navigate($event)" />
        @if (visibleOptions().length) {
          <ul #list class="azure-assignee-options azure-tag-options" id="azure-tag-options" role="listbox" aria-label="Tag suggestions">
            @for (option of visibleOptions(); track option.tag; let index = $index) {
              <li [id]="'azure-tag-option-' + index" role="option" [attr.aria-selected]="index === activeIndex()"
                (mousedown)="$event.preventDefault()" (click)="submit(option.tag)">
                {{ option.create ? 'Create tag “' + option.tag + '”' : option.tag }}
              </li>
            }
          </ul>
        }
        @if (focused() && lookup() === 'loading') {
          <small class="azure-assignee-status" role="status">Loading Azure Boards tags…</small>
        } @else if (focused() && lookup() === 'error') {
          <small class="azure-assignee-status" role="status">Azure Boards tag suggestions are unavailable. You can still enter a tag.</small>
        }
      </div>
      @if (error()) { <small id="azure-tag-error" class="azure-tag-error" role="alert">{{ error() }}</small> }
    }
  `,
})
export class AzureTagsComponent {
  private readonly azure = inject(AzureWorkspace);
  private readonly controller = new AbortController();
  private readonly catalog = signal<string[]>([]);
  readonly value = input('');
  readonly editable = input(false);
  readonly disabled = input(false);
  readonly valueChange = output<string>();
  readonly tags = computed(() => splitAzureTags(this.value()));
  readonly adding = signal(false);
  readonly draft = signal('');
  readonly error = signal('');
  readonly focused = signal(false);
  readonly activeIndex = signal(-1);
  readonly lookup = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  readonly visibleOptions = computed(() => {
    if (!this.focused() || this.disabled()) return [];
    const text = this.draft().trim();
    const query = text.toLowerCase();
    const existing = this.catalog();
    const applied = new Set(this.tags());
    const options = existing.filter(tag => !applied.has(tag) && tag.toLowerCase().includes(query))
      .sort((a, b) => Number(b.toLowerCase().startsWith(query)) - Number(a.toLowerCase().startsWith(query)))
      .slice(0, 10).map(tag => ({ tag, create: false }));
    if (validTag(text) && !applied.has(text) && !existing.includes(text) && this.lookup() !== 'loading') {
      options.push({ tag: text, create: true });
    }
    return options;
  });
  readonly addIcon = LucidePlus;
  readonly removeIcon = LucideX;
  private readonly addChip = viewChild<ElementRef<HTMLButtonElement>>('addChip');
  private readonly entry = viewChild<ElementRef<HTMLInputElement>>('tagInput');
  private readonly list = viewChild<ElementRef<HTMLUListElement>>('list');

  constructor() {
    effect(() => this.entry()?.nativeElement.focus());
    inject(DestroyRef).onDestroy(() => this.controller.abort());
  }

  open(): void {
    this.adding.set(true);
    this.entry()?.nativeElement.focus();
    if (this.lookup() === 'idle' || this.lookup() === 'error') void this.loadTags();
  }

  updateDraft(value: string): void {
    this.draft.set(value);
    this.error.set('');
    this.activeIndex.set(-1);
  }

  submit(tag: string): void {
    if (this.disabled()) return;
    if (!tag) return;
    if (!validTag(tag)) {
      this.error.set('Use up to 400 characters without commas, semicolons, or line breaks.');
      return;
    }
    if (this.tags().includes(tag)) {
      this.error.set('This tag is already added.');
      return;
    }
    this.valueChange.emit([...this.tags(), tag].join('; '));
    this.reset();
  }

  remove(tag: string): void {
    this.valueChange.emit(this.tags().filter(value => value !== tag).join('; '));
    this.addChip()?.nativeElement.focus();
  }

  blur(): void {
    this.focused.set(false);
    this.activeIndex.set(-1);
  }

  navigate(event: KeyboardEvent): void {
    if (event.isComposing) return;
    const options = this.visibleOptions();
    const active = this.activeIndex();
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.reset();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      this.submit(options[active]?.tag ?? this.draft().trim());
    } else if (options.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      const index = active < 0 ? (direction === 1 ? 0 : options.length - 1)
        : (active + direction + options.length) % options.length;
      this.activeIndex.set(index);
      this.list()?.nativeElement.children[index]?.scrollIntoView({ block: 'nearest' });
    }
  }

  private async loadTags(): Promise<void> {
    this.lookup.set('loading');
    try {
      const tags = await this.azure.listTags(this.controller.signal);
      if (this.controller.signal.aborted) return;
      this.catalog.set([...new Set(tags.map(tag => tag.trim()).filter(validTag))]);
      this.activeIndex.set(-1);
      this.lookup.set('ready');
    } catch {
      if (!this.controller.signal.aborted) this.lookup.set('error');
    }
  }

  private reset(): void {
    this.adding.set(false);
    this.blur();
    this.updateDraft('');
    this.addChip()?.nativeElement.focus();
  }
}
