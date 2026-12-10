import { DatePipe, PercentPipe } from '@angular/common';
import { Component, signal, computed, DestroyRef, inject } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink, RouterOutlet, provideRouter } from '@angular/router';

interface Policy {
  examCount: number;
  examMinutes: number;
  studyLimit: number;
  readiness: boolean;
}
interface Catalog { name: string; color: string; grants: string[]; policy: Policy; signedIn: boolean }
interface Question {
  id: string; domain: string; prompt: string; options: string[]; selected: number | null;
  correct?: number; explanation?: string; reference?: string;
}
interface Attempt {
  id: string; mode: 'study' | 'exam'; status: 'active' | 'submitted' | 'abandoned' | 'expired';
  count: number; cursor: number; deadline: string | null; answered: number; flagged: number[];
  question: Question; review?: Question[]; score: number | null; revision: number;
  startedAt: string; finishedAt: string | null;
}
interface History { id: string; status: Attempt['status']; score: number | null; count: number; startedAt: string }

@Component({
  standalone: true,
  imports: [RouterLink],
  template: `
    <header class="masthead">
      <a routerLink="/" class="brand"><span class="brand-mark" aria-hidden="true">CP</span> Certification Practice</a>
    </header>
    <main class="content landing">
      <div class="landing-copy">
        <h1>Practice for your cybersecurity certification</h1>
        <p class="lede">Study at your own pace or take a timed ISC2 Certified in Cybersecurity practice exam.</p>
      </div>
      <section class="portal-picker" aria-labelledby="portal-heading">
        <h2 id="portal-heading">Choose your organization</h2>
        <div class="grid">
          <a class="panel tenant" routerLink="/t/trial-lab"><strong>Fieldstone Training</strong><span>Trial only</span></a>
          <a class="panel tenant" routerLink="/t/basic-lab"><strong>Northline Security</strong><span>Basic + Trial</span></a>
        </div>
      </section>
    </main>
  `
})
class Landing {}

@Component({
  standalone: true,
  imports: [RouterLink, DatePipe, PercentPipe],
  templateUrl: './simulator.html'
})
class Simulator {
  private readonly route = inject(ActivatedRoute);
  private readonly destroy = inject(DestroyRef);
  readonly tenant = this.route.snapshot.paramMap.get('tenant') ?? '';
  readonly catalog = signal<Catalog | null>(null);
  readonly attempt = signal<Attempt | null>(null);
  readonly history = signal<History[]>([]);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly studyCount = signal(2);
  readonly now = signal(Date.now());
  readonly editingAnswer = signal(false);
  readonly restartExamId = signal<string | null>(null);
  readonly activeExam = computed(() => this.history().find(item => item.status === 'active'));
  readonly elapsed = computed(() => {
    const attempt = this.attempt();
    if (!attempt?.finishedAt) return '';
    const seconds = Math.max(0, Math.floor((Date.parse(attempt.finishedAt) - Date.parse(attempt.startedAt)) / 1000));
    return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  });
  readonly confirmation = signal<'submit' | 'abandon' | null>(null);
  readonly clock = computed(() => {
    const deadline = this.attempt()?.deadline;
    if (!deadline) return '';
    const seconds = Math.max(0, Math.ceil((Date.parse(deadline) - this.now()) / 1000));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  });

  constructor() {
    const timer = setInterval(() => {
      this.now.set(Date.now());
      const current = this.attempt();
      if (current?.status === 'active' && current.deadline && this.clock() === '0:00' && !this.busy()) {
        void this.openAttempt(current.id);
      }
    }, 1000);
    this.destroy.onDestroy(() => clearInterval(timer));
    void this.run(async () => {
      await this.refresh();
      const catalog = this.catalog();
      if (catalog) this.studyCount.set(Math.min(2, catalog.policy.studyLimit));
    });
  }

  private async request<T>(action: string, body?: object, id?: string): Promise<T> {
    const result = await fetch(`/api/v1/tenants/${encodeURIComponent(this.tenant)}/${action}${id ? `?id=${encodeURIComponent(id)}` : ''}`, {
      credentials: 'same-origin',
      ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    });
    const data = await result.json();
    if (!result.ok) throw new Error(data.error ?? 'The request failed.');
    return data;
  }

  private async run(operation: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await operation();
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'The request failed.');
    } finally {
      this.busy.set(false);
    }
  }

  private async refresh() {
    const catalog = await this.request<Catalog>('catalog');
    this.catalog.set(catalog);
    this.history.set(catalog.signedIn ? await this.request<History[]>('history') : []);
  }

  enter() {
    return this.run(async () => {
      await this.request('session', {});
      await this.refresh();
    });
  }

  start(mode: Attempt['mode'], count = this.studyCount(), replaceId?: string) {
    return this.run(async () => {
      this.showAttempt(await this.request<Attempt>('start', { mode, count, replaceId }));
      this.restartExamId.set(null);
    });
  }

  private showAttempt(attempt: Attempt) {
    this.now.set(Date.now());
    this.attempt.set(attempt);
    this.editingAnswer.set(false);
  }

  selectAnswer(index: number) {
    return this.update(this.editingAnswer() ? 'change-answer' : 'answer', index);
  }

  reviewFlagged() {
    const first = this.attempt()?.flagged.at(0);
    if (first !== undefined) return this.update('move', first);
  }

  openAttempt(id: string) {
    return this.run(async () => {
      this.showAttempt(await this.request<Attempt>('attempt', undefined, id));
    });
  }

  update(operation: string, value?: number) {
    const active = this.attempt();
    if (!active) return;
    return this.run(async () => {
      this.showAttempt(await this.request<Attempt>('attempt', { id: active.id, revision: active.revision, operation, value }));
      this.confirmation.set(null);
    });
  }

  leave() {
    this.attempt.set(null);
    this.confirmation.set(null);
    return this.run(() => this.refresh());
  }
}

@Component({ selector: 'exam-root', standalone: true, imports: [RouterOutlet], template: '<div class="acc-theme"><router-outlet /></div>' })
class Root {}

bootstrapApplication(Root, { providers: [provideRouter([
  { path: '', component: Landing },
  { path: 't/:tenant', component: Simulator, runGuardsAndResolvers: 'always' },
  { path: '**', redirectTo: '' }
])] }).catch(console.error);
