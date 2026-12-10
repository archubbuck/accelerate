import { DatePipe } from '@angular/common';
import { Component, computed, input, OnInit, signal } from '@angular/core';
import { FeedbackDialog, feedbackClassifications, feedbackTypes, readFeedbackResponse, type FeedbackEntry, type ScoredExam } from './feedback-dialog';

interface FeedbackHistory { items: FeedbackEntry[]; exams: ScoredExam[]; before: string | null }

@Component({
  selector: 'exam-feedback-page',
  imports: [DatePipe, FeedbackDialog],
  templateUrl: './feedback-page.html',
  styleUrl: './feedback-page.css'
})
export class FeedbackPage implements OnInit {
  readonly endpoint = input.required<string>();
  readonly tracks = input.required<readonly { id: string; name: string }[]>();
  readonly tracksById = computed(() => new Map(this.tracks().map(track => [track.id, track.name])));
  readonly items = signal<FeedbackEntry[]>([]);
  readonly exams = signal<ScoredExam[]>([]);
  readonly before = signal<string | null>(null);
  readonly loading = signal(false);
  readonly loadError = signal('');
  readonly receipt = signal('');

  ngOnInit() {
    void this.load();
  }

  typeName(type: string) {
    return feedbackTypes[type as keyof typeof feedbackTypes] ?? type;
  }

  classificationName(classification: string) {
    return feedbackClassifications[classification as keyof typeof feedbackClassifications] ?? classification;
  }

  async load(before?: string) {
    this.loading.set(true);
    this.loadError.set('');
    try {
      const query = before ? `?before=${encodeURIComponent(before)}` : '';
      const page = await readFeedbackResponse<FeedbackHistory>(await fetch(this.endpoint() + query));
      if (!before) this.exams.set(page.exams);
      this.items.update(items => before ? [...items, ...page.items] : page.items);
      this.before.set(page.before);
    } catch {
      this.loadError.set('Could not load feedback history. Try again.');
    } finally {
      this.loading.set(false);
    }
  }

  onSaved(saved: FeedbackEntry) {
    this.items.update(items => [saved, ...items.filter(item => item.id !== saved.id)]);
    this.receipt.set('Feedback submitted. Thank you for sharing it.');
    void this.load();
  }
}
