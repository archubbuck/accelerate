import { DatePipe } from '@angular/common';
import { Component, computed, input, OnInit, signal } from '@angular/core';

interface ScoredExam { id: string; track: string; finishedAt: string | null }
interface FeedbackEntry {
  id: string;
  type: string;
  rating: number | null;
  recommendation: number | null;
  classification: string | null;
  comment: string;
  createdAt: string;
  exam: ScoredExam | null;
}
interface FeedbackHistory { items: FeedbackEntry[]; exams: ScoredExam[]; before: string | null }

const types = {
  platform: 'Platform satisfaction',
  exam: 'Exam session',
  feature: 'Feature request',
  bug: 'Bug report'
};
const classifications = {
  general: 'General',
  content: 'Content error',
  usability: 'Usability',
  performance: 'Performance',
  access: 'Access',
  suggestion: 'Suggestion',
  other: 'Other'
};
type FeedbackType = keyof typeof types;

@Component({
  selector: 'exam-feedback-page',
  imports: [DatePipe],
  templateUrl: './feedback-page.html',
  styleUrl: './feedback-page.css'
})
export class FeedbackPage implements OnInit {
  readonly endpoint = input.required<string>();
  readonly tracks = input.required<readonly { id: string; name: string }[]>();
  readonly tracksById = computed(() => new Map(this.tracks().map(track => [track.id, track.name])));
  readonly types = Object.entries(types);
  readonly classifications = Object.entries(classifications);
  readonly ratings = [1, 2, 3, 4, 5];
  readonly selectedType = signal<FeedbackType>('platform');
  readonly canLinkExam = computed(() => this.selectedType() === 'exam' || this.selectedType() === 'bug');
  readonly items = signal<FeedbackEntry[]>([]);
  readonly exams = signal<ScoredExam[]>([]);
  readonly before = signal<string | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly loadError = signal('');
  readonly submitError = signal('');
  readonly receipt = signal('');
  private opener?: HTMLButtonElement;
  private pending?: { key: string; payload: string };

  ngOnInit() {
    void this.load();
  }

  typeName(type: string) {
    return types[type as FeedbackType] ?? type;
  }

  classificationName(classification: string) {
    return classifications[classification as keyof typeof classifications] ?? classification;
  }

  async load(before?: string) {
    this.loading.set(true);
    this.loadError.set('');
    try {
      const query = before ? `?before=${encodeURIComponent(before)}` : '';
      const page = await this.readResponse<FeedbackHistory>(await fetch(this.endpoint() + query));
      if (!before) this.exams.set(page.exams);
      this.items.update(items => before ? [...items, ...page.items] : page.items);
      this.before.set(page.before);
    } catch {
      this.loadError.set('Could not load feedback history. Try again.');
    } finally {
      this.loading.set(false);
    }
  }

  open(dialog: HTMLDialogElement, form: HTMLFormElement, opener: HTMLButtonElement) {
    this.opener = opener;
    this.receipt.set('');
    this.submitError.set('');
    this.selectedType.set('platform');
    form.reset();
    (form.elements.namedItem('comment') as HTMLTextAreaElement).setCustomValidity('');
    dialog.showModal();
  }

  close() {
    this.opener?.focus();
  }

  cancel(event: Event) {
    if (this.saving()) event.preventDefault();
  }

  setType(value: string) {
    this.selectedType.set(value as FeedbackType);
    this.submitError.set('');
  }

  async submit(event: Event, dialog: HTMLDialogElement, form: HTMLFormElement) {
    event.preventDefault();
    if (this.saving()) return;
    const data = new FormData(form);
    const comment = String(data.get('comment') ?? '').trim();
    const commentField = form.elements.namedItem('comment') as HTMLTextAreaElement;
    if (this.selectedType() !== 'platform' && !comment) {
      commentField.setCustomValidity('Enter a comment describing your feedback.');
      commentField.reportValidity();
      return;
    }
    const payload = {
      type: this.selectedType(),
      comment,
      rating: data.get('rating') ? Number(data.get('rating')) : null,
      recommendation: data.get('recommendation') ? Number(data.get('recommendation')) : null,
      classification: data.get('classification') || null,
      attemptId: data.get('attempt') || null
    };
    const serialized = JSON.stringify(payload);
    if (this.pending?.payload !== serialized) this.pending = { key: crypto.randomUUID(), payload: serialized };
    this.saving.set(true);
    this.submitError.set('');
    try {
      const saved = await this.readResponse<FeedbackEntry>(await fetch(this.endpoint(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, submissionKey: this.pending.key })
      }));
      this.pending = undefined;
      this.items.update(items => [saved, ...items.filter(item => item.id !== saved.id)]);
      this.receipt.set('Feedback submitted. Thank you for sharing it.');
      await this.load();
      this.saving.set(false);
      dialog.close();
    } catch (error) {
      this.submitError.set(error instanceof Error ? error.message : 'Could not send feedback. Try again.');
    } finally {
      this.saving.set(false);
    }
  }

  private async readResponse<T>(response: Response): Promise<T> {
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) throw new Error(data?.error ?? 'Could not send feedback. Try again.');
    return data;
  }
}
