import { DatePipe } from '@angular/common';
import { afterNextRender, Component, computed, ElementRef, inject, Injector, input, output, signal, viewChild } from '@angular/core';
import { simulatorRequest } from './simulator-api';

export interface ScoredExam { id: string; track: string; finishedAt: string | null; score?: number | null; count?: number }
export interface FeedbackReport { id: string; track: string; createdAt: string }
export interface FeedbackEntry {
  id: string;
  type: string;
  rating: number | null;
  recommendation: number | null;
  classification: string | null;
  comment: string;
  createdAt: string;
  exam: ScoredExam | null;
  question?: { id: string; position: number; prompt?: string };
  readinessReport?: { id: string; track: string; createdAt: string };
  studyResource?: { id: string; title: string; url: string };
  supportTicket?: { id: string; reference: string; subject: string };
}
export const feedbackTypes = {
  platform: 'Platform satisfaction',
  exam: 'Exam session',
  feature: 'Feature request',
  bug: 'Bug report',
  question: 'Question',
  readiness: 'Readiness report',
  resource: 'Study resource',
  ticket: 'Support ticket'
};
export const feedbackClassifications = {
  general: 'General',
  content: 'Content error',
  usability: 'Usability',
  performance: 'Performance',
  access: 'Access',
  suggestion: 'Suggestion',
  other: 'Other'
};
type FeedbackType = keyof typeof feedbackTypes;

export type FeedbackContext =
  | { type: 'question'; attemptId: string; questionId: string; position: number; trackName: string }
  | { type: 'readiness'; reportId: string; date: string; trackName: string }
  | { type: 'resource'; attemptId: string; questionId: string; resourceId: string; title: string }
  | { type: 'ticket'; ticketId: string; reference: string; subject: string };

@Component({
  selector: 'exam-feedback-dialog',
  imports: [DatePipe],
  templateUrl: './feedback-dialog.html',
  styleUrl: './feedback-dialog.css'
})
export class FeedbackDialog {
  private readonly injector = inject(Injector);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly form = viewChild.required<ElementRef<HTMLFormElement>>('form');
  private readonly comment = viewChild.required<ElementRef<HTMLTextAreaElement>>('comment');
  readonly tenant = input.required<string>();
  readonly exams = input<readonly ScoredExam[]>([]);
  readonly reports = input<readonly FeedbackReport[]>([]);
  readonly tracksById = input<ReadonlyMap<string, string>>(new Map());
  readonly saved = output<FeedbackEntry>();
  readonly types = computed(() => Object.entries(feedbackTypes).filter(([type]) =>
    ['platform', 'exam', 'feature', 'bug'].includes(type) || (type === 'readiness' && this.reports().length > 0)));
  readonly classifications = Object.entries(feedbackClassifications);
  readonly typeLabels = feedbackTypes;
  readonly ratings = [1, 2, 3, 4, 5];
  readonly selectedType = signal<FeedbackType>('platform');
  readonly context = signal<FeedbackContext | null>(null);
  readonly canLinkExam = computed(() => !this.context() && (this.selectedType() === 'exam' || this.selectedType() === 'bug'));
  readonly canLinkReport = computed(() => !this.context() && this.selectedType() === 'readiness');
  readonly saving = signal(false);
  readonly submitError = signal('');
  private opener?: HTMLButtonElement;
  private pending?: { key: string; payload: string };

  open(opener: HTMLButtonElement, context: FeedbackContext | null = null) {
    this.opener = opener;
    this.submitError.set('');
    this.context.set(context);
    this.selectedType.set(context?.type ?? 'platform');
    const form = this.form().nativeElement;
    form.reset();
    (form.elements.namedItem('comment') as HTMLTextAreaElement).setCustomValidity('');
    afterNextRender(() => {
      this.dialog().nativeElement.showModal();
      if (context) this.comment().nativeElement.focus();
    }, { injector: this.injector });
  }

  close() {
    this.opener?.focus({ preventScroll: true });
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
    const context = this.context();
    const payload = {
      type: this.selectedType(),
      comment,
      rating: data.get('rating') ? Number(data.get('rating')) : null,
      recommendation: data.get('recommendation') ? Number(data.get('recommendation')) : null,
      classification: data.get('classification') || null,
      attemptId: context?.type === 'question' || context?.type === 'resource' ? context.attemptId : data.get('attempt') || null,
      questionId: context?.type === 'question' || context?.type === 'resource' ? context.questionId : null,
      readinessReportId: context?.type === 'readiness' ? context.reportId : data.get('report') || null,
      studyResourceId: context?.type === 'resource' ? context.resourceId : null,
      supportTicketId: context?.type === 'ticket' ? context.ticketId : null
    };
    const serialized = JSON.stringify(payload);
    if (this.pending?.payload !== serialized) this.pending = { key: crypto.randomUUID(), payload: serialized };
    this.saving.set(true);
    this.submitError.set('');
    try {
      const saved = await simulatorRequest<FeedbackEntry>(this.tenant(), 'feedback', {
        body: { ...payload, submissionKey: this.pending.key }
      });
      this.pending = undefined;
      this.saving.set(false);
      dialog.close();
      this.saved.emit(saved);
    } catch (error) {
      this.submitError.set(error instanceof Error ? error.message : 'Could not send feedback. Try again.');
    } finally {
      this.saving.set(false);
    }
  }

}
