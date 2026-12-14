import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { LucideDynamicIcon, LucidePlus, LucideX } from '@lucide/angular';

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
        <input #tagInput type="text" class="acc-field-input" aria-label="New tag" placeholder="New tag"
          autocomplete="off" [value]="draft()" [disabled]="disabled()"
          [attr.aria-invalid]="error() ? 'true' : null" [attr.aria-describedby]="error() ? 'azure-tag-error' : null"
          (input)="updateDraft($any($event.target).value)" (keydown.enter)="submit($event)"
          (keydown.escape)="cancel($event)" />
        <button type="button" class="plain-button" [disabled]="disabled() || !draft().trim()" (click)="submit()">Add</button>
      </div>
      @if (error()) { <small id="azure-tag-error" class="azure-tag-error" role="alert">{{ error() }}</small> }
    }
  `,
})
export class AzureTagsComponent {
  readonly value = input('');
  readonly editable = input(false);
  readonly disabled = input(false);
  readonly valueChange = output<string>();
  readonly tags = computed(() => splitAzureTags(this.value()));
  readonly adding = signal(false);
  readonly draft = signal('');
  readonly error = signal('');
  readonly addIcon = LucidePlus;
  readonly removeIcon = LucideX;
  private readonly addChip = viewChild<ElementRef<HTMLButtonElement>>('addChip');
  private readonly entry = viewChild<ElementRef<HTMLInputElement>>('tagInput');

  constructor() {
    effect(() => this.entry()?.nativeElement.focus());
  }

  open(): void {
    this.adding.set(true);
    this.entry()?.nativeElement.focus();
  }

  updateDraft(value: string): void {
    this.draft.set(value);
    this.error.set('');
  }

  submit(event?: Event): void {
    event?.preventDefault();
    if (this.disabled()) return;
    const tag = this.draft().trim();
    if (!tag) return;
    if (Array.from(tag).length > 400 || /[,;\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(tag)) {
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

  cancel(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.reset();
  }

  private reset(): void {
    this.adding.set(false);
    this.updateDraft('');
    this.addChip()?.nativeElement.focus();
  }
}
