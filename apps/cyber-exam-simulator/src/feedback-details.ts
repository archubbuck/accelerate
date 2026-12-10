import { DatePipe } from '@angular/common';
import { Component, input } from '@angular/core';
import { feedbackClassifications, type FeedbackEntry } from './feedback-dialog';

@Component({
  selector: 'exam-feedback-details',
  imports: [DatePipe],
  templateUrl: './feedback-details.html',
  styles: [`
    :host { display: block; }
    .submission-details, dd { margin: 0; }
    .submission-details { display: flex; flex-wrap: wrap; gap: .5rem 1.5rem; }
    .submission-details:not(:empty) { margin-top: .75rem; }
    dt { color: var(--acc-muted); }
    .submission-comment, .question-prompt { overflow-wrap: anywhere; white-space: pre-wrap; margin-bottom: 0; }
  `]
})
export class FeedbackDetails {
  readonly entry = input.required<FeedbackEntry>({ alias: 'item' });
  readonly tracksById = input.required<ReadonlyMap<string, string>>();

  classificationName(classification: string) {
    return feedbackClassifications[classification as keyof typeof feedbackClassifications] ?? classification;
  }
}
