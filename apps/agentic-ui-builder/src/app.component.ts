import { NgTemplateOutlet } from '@angular/common';
import { afterRenderEffect, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { toFormSignal } from '@accelerate/angular/forms';
import { createForm } from '@accelerate/ui/forms';
import { historyLimit, parsePage, promptLimit, type Message } from '../shared/page.ts';
import { readActivePage, readPages, savePage, savedHistoryLimit, setActivePage, type SavedPage } from './page-library';
import { PagePreviewComponent } from './page-preview.component';

@Component({
  selector: 'app-root',
  imports: [NgTemplateOutlet, PagePreviewComponent],
  templateUrl: './app.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'acc-theme' },
})
export class AppComponent {
  readonly pages = signal<SavedPage[]>([]);
  readonly activeId = signal<string | null>(null);
  readonly active = computed(() => this.pages().find(page => page.id === this.activeId()));
  private readonly activeYaml = computed(() => this.active()?.yaml);
  readonly definition = computed(() => {
    const yaml = this.activeYaml();
    return yaml && parsePage(yaml);
  });
  readonly draftMessages = signal<Message[]>([]);
  readonly messages = computed(() => this.active()?.messages ?? this.draftMessages());
  readonly pending = signal('');
  readonly error = signal('');
  readonly storageError = signal('');
  readonly view = signal<'preview' | 'yaml'>('preview');
  readonly copyStatus = signal('');
  readonly promptLimit = promptLimit;
  readonly composer = createForm({ prompt: '' }, ({ prompt }) =>
    prompt.trim() && prompt.trim().length <= promptLimit ? {} : { prompt: 'Enter a prompt.' },
  );
  readonly form = toFormSignal(this.composer, inject(DestroyRef));
  readonly suggestions = [
    { label: 'Project dashboard', prompt: 'Build a project dashboard with delivery metrics, an upcoming milestones table, and a notice about the next release.' },
    { label: 'Customer intake', prompt: 'Build a customer intake page with contact fields, a project type selector, and an overview of what happens after submission.' },
    { label: 'Event overview', prompt: 'Build an event overview for a local design conference with a schedule table, venue details, and a registration form.' },
  ];
  private readonly chatLog = viewChild<ElementRef<HTMLElement>>('chatLog');

  constructor() {
    try {
      this.pages.set(readPages(localStorage));
      this.activeId.set(readActivePage(localStorage));
    } catch {
      this.reportStorageError();
    }
    afterRenderEffect(() => {
      this.messages();
      this.pending();
      const log = this.chatLog()?.nativeElement;
      if (log) log.scrollTop = log.scrollHeight;
    });
  }

  selectPage(id: string | null): void {
    if (this.pending()) return;
    this.activeId.set(id);
    this.draftMessages.set([]);
    this.composer.reset();
    this.error.set('');
    this.copyStatus.set('');
    this.view.set('preview');
    this.rememberActivePage(id);
  }

  async submit(): Promise<void> {
    if (this.pending() || !this.form().valid) return;
    const previous = this.active();
    const history = this.messages();
    const prompt = this.form().values.prompt.trim();
    this.pending.set(prompt);
    this.error.set('');

    try {
      const response = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, currentYaml: previous?.yaml ?? null, history: history.slice(-historyLimit) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Page generation failed.');
      if (typeof result.reply !== 'string' || !result.reply.trim()
        || (result.yaml !== null && typeof result.yaml !== 'string')) {
        throw new Error('The page builder returned an invalid response.');
      }

      const messages: Message[] = [
        ...history,
        { role: 'user', content: prompt },
        { role: 'assistant', content: result.reply },
      ];
      const yaml = result.yaml ?? previous?.yaml;
      if (yaml) {
        const page: SavedPage = {
          id: previous?.id ?? crypto.randomUUID(),
          title: parsePage(yaml).title,
          yaml,
          messages: messages.slice(-savedHistoryLimit),
          updatedAt: Date.now(),
        };
        this.pages.update(pages => [page, ...pages.filter(item => item.id !== page.id)]);
        this.activeId.set(page.id);
        try {
          savePage(localStorage, page);
          this.rememberActivePage(page.id);
        } catch {
          this.reportStorageError();
        }
        if (result.yaml !== null) {
          this.copyStatus.set('');
          this.view.set('preview');
        }
      } else {
        this.draftMessages.set(messages.slice(-savedHistoryLimit));
      }
      this.composer.reset();
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Page generation failed.');
    } finally {
      this.pending.set('');
    }
  }

  async copyYaml(yaml: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(yaml);
      this.copyStatus.set('Copied');
    } catch {
      this.copyStatus.set('Clipboard unavailable. Select the YAML to copy it.');
    }
  }

  private rememberActivePage(id: string | null): void {
    try {
      setActivePage(localStorage, id);
    } catch {
      this.reportStorageError();
    }
  }

  private reportStorageError(): void {
    this.storageError.set('Browser storage is unavailable or full. Recent changes may be lost when you reload.');
  }
}
