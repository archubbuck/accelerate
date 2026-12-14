import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { AzureApiError, AzureWorkspace, type AzureAssignee } from './azure-workspace';

@Component({
  selector: 'app-azure-assignee',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="azure-assignee">
      <input type="text" class="acc-field-input" role="combobox" aria-autocomplete="list" autocomplete="off"
        maxlength="256" placeholder="Search by name or email"
        [attr.aria-labelledby]="labelId()" [attr.aria-expanded]="visibleOptions().length > 0"
        [attr.aria-controls]="visibleOptions().length ? listId : null"
        [attr.aria-activedescendant]="activeIndex() >= 0 && visibleOptions().length ? listId + '-' + activeIndex() : null"
        [attr.aria-describedby]="status() ? statusId : null" [required]="required()" [disabled]="disabled()"
        [value]="value()" (focus)="focused.set(true)" (blur)="close()" (input)="change($any($event.target).value)"
        (keydown)="navigate($event)" />
      @if (visibleOptions().length) {
        <ul #list class="azure-assignee-options" [id]="listId" role="listbox" [attr.aria-labelledby]="labelId()">
          @for (assignee of visibleOptions(); track assignee.account; let index = $index) {
            <li [id]="listId + '-' + index" role="option" [attr.aria-selected]="index === activeIndex()"
              (mousedown)="$event.preventDefault()" (click)="choose(assignee)">
              <span>{{ assignee.name }}</span>
              @if (assignee.name !== assignee.account) { <small>{{ assignee.account }}</small> }
            </li>
          }
        </ul>
      }
      @if (status(); as message) {
        <small class="azure-assignee-status" [id]="statusId" role="status">{{ message }}</small>
      }
    </div>
  `,
})
export class AzureAssigneeComponent {
  private readonly azure = inject(AzureWorkspace);
  private readonly list = viewChild<ElementRef<HTMLUListElement>>('list');
  readonly labelId = input.required<string>();
  readonly value = input.required<string>();
  readonly options = input<AzureAssignee[]>([]);
  readonly required = input(false);
  readonly disabled = input(false);
  readonly valueChange = output<string>();
  readonly listId = 'azure-assignee-options';
  readonly statusId = 'azure-assignee-status';
  readonly focused = signal(false);
  readonly activeIndex = signal(-1);
  private readonly query = signal('');
  private readonly matches = signal<AzureAssignee[]>([]);
  private readonly lookup = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  private readonly lookupError = signal('');
  readonly visibleOptions = computed(() => this.focused() && !this.disabled() ? this.matches() : []);
  readonly status = computed(() => {
    if (!this.focused() || this.disabled()) return '';
    switch (this.lookup()) {
      case 'loading': return 'Searching Azure Boards…';
      case 'error': return this.lookupError();
      case 'ready': return this.matches().length ? '' : 'No matching people. Enter an exact account or email.';
      default: return '';
    }
  });

  constructor() {
    effect(onCleanup => {
      const query = this.query().trim();
      const options = this.options();
      if (!this.focused() || this.disabled() || query.length < 2) {
        this.matches.set([]);
        this.lookup.set('idle');
        return;
      }
      if (options.length) {
        const term = query.toLowerCase();
        this.matches.set(options.filter(option =>
          option.name.toLowerCase().includes(term) || option.account.toLowerCase().includes(term),
        ).slice(0, 12));
        this.lookup.set('ready');
        return;
      }
      if (query.length > 128) {
        this.lookupError.set('Use up to 128 characters to search.');
        this.lookup.set('error');
        return;
      }

      const controller = new AbortController();
      this.lookup.set('loading');
      const timeout = setTimeout(async () => {
        try {
          const matches = await this.azure.searchAssignees(query, controller.signal);
          if (controller.signal.aborted) return;
          this.matches.set(matches);
          this.lookup.set('ready');
        } catch (error) {
          if (controller.signal.aborted) return;
          this.lookupError.set(error instanceof AzureApiError ? error.message :
            'Azure Boards search is unavailable. Enter an exact account or email.');
          this.lookup.set('error');
        }
      }, 250);
      onCleanup(() => {
        clearTimeout(timeout);
        controller.abort();
      });
    });
  }

  change(value: string): void {
    this.matches.set([]);
    this.activeIndex.set(-1);
    this.focused.set(true);
    this.query.set(value);
    this.valueChange.emit(value);
  }

  close(): void {
    this.focused.set(false);
    this.activeIndex.set(-1);
  }

  choose(assignee: AzureAssignee): void {
    this.query.set('');
    this.close();
    this.valueChange.emit(assignee.account);
  }

  navigate(event: KeyboardEvent): void {
    const options = this.visibleOptions();
    const active = this.activeIndex();
    if (event.key === 'Escape' && (options.length || this.status())) {
      this.close();
      event.preventDefault();
      event.stopPropagation();
    } else if (event.key === 'Enter' && options[active]) {
      event.preventDefault();
      this.choose(options[active]);
    } else if (options.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      const next = active < 0 ? (event.key === 'ArrowDown' ? 0 : options.length - 1)
        : (active + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
      this.activeIndex.set(next);
      this.list()?.nativeElement.children[next]?.scrollIntoView({ block: 'nearest' });
    }
  }
}
