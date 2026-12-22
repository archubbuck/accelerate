import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FeedbackDialog, feedbackTypes, type FeedbackEntry, type FeedbackReport, type ScoredExam } from './feedback-dialog';
import { FeedbackDetails } from './feedback-details';
import { simulatorRequest } from './simulator-api';

interface FeedbackHistory { items: FeedbackEntry[]; exams: ScoredExam[]; reports: FeedbackReport[]; before: string | null }

@Component({
  selector: 'exam-feedback-page',
  imports: [DatePipe, RouterLink, FeedbackDialog, FeedbackDetails],
  templateUrl: './feedback-page.html',
  styleUrl: './feedback-page.css'
})
export class FeedbackPage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  readonly tenant = this.route.snapshot.paramMap.get('tenant') ?? '';
  readonly feedbackId = this.route.snapshot.paramMap.get('feedbackId');
  readonly tracks = input.required<readonly { id: string; name: string }[]>();
  readonly tracksById = computed(() => new Map(this.tracks().map(track => [track.id, track.name])));
  readonly items = signal<FeedbackEntry[]>([]);
  readonly exams = signal<ScoredExam[]>([]);
  readonly reports = signal<FeedbackReport[]>([]);
  readonly detail = signal<FeedbackEntry | null>(null);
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

  async load(before?: string) {
    if (this.loading()) return;
    this.loading.set(true);
    this.loadError.set('');
    try {
      if (this.feedbackId) {
        this.detail.set(await simulatorRequest<FeedbackEntry>(this.tenant, 'feedback', { id: this.feedbackId }));
        return;
      }
      const page = await simulatorRequest<FeedbackHistory>(this.tenant, 'feedback', { query: before ? { before } : undefined });
      if (!before) {
        this.exams.set(page.exams);
        this.reports.set(page.reports ?? []);
      }
      this.items.update(items => before ? [...items, ...page.items] : page.items);
      this.before.set(page.before);
    } catch (error) {
      this.loadError.set(this.feedbackId && error instanceof Error
        ? error.message : 'Could not load feedback history. Try again.');
    } finally {
      this.loading.set(false);
    }
  }

  onSaved(saved: FeedbackEntry) {
    this.items.update(items => [saved, ...items.filter(item => item.id !== saved.id)]);
    this.receipt.set('Feedback submitted. Thank you for sharing it.');
  }
}
