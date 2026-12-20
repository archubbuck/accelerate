import { DatePipe, DOCUMENT, PercentPipe } from '@angular/common';
import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, Injector, signal, viewChild, viewChildren } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink, RouterOutlet, provideRouter, type RedirectFunction } from '@angular/router';
import { answerLabel } from '../shared/answer-label.mjs';
import { QuestionTimer } from '../shared/question-timer.mjs';
import { FeedbackQueue } from './feedback-queue';
import { FeedbackDialog, type FeedbackEntry } from './feedback-dialog';
import { FeedbackPage } from './feedback-page';
import { Landing } from './landing';
import { monthlyOptions, ProgressChart, trendOptions, type ProgressAttempt, type ProgressMonth } from './progress-chart';
import { loadSimulatorCatalog, simulatorEndpoint, simulatorRequest } from './simulator-api';
import type { ProductionCatalog } from './production-auth';
import { AppNavigation, NavigationSession } from './app-navigation';
import { Support } from './support';
import { SupportQueue } from './support-queue';

interface Policy {
  examCount: number;
  examMinutes: number;
  studyLimit: number;
  readiness: boolean;
}
interface Track {
  id: string; name: string; summary: string; objectives?: string; objectivesUrl?: string; difficulty?: string; studyHours?: number; passingScore?: number; exam: boolean; study: boolean;
  examCount: number; examMinutes: number; studyLimit: number; sample: boolean;
  subscription?: { exam: boolean; study: boolean; examCount: number; examMinutes: number; studyLimit: number; sample: boolean; locked: boolean };
}
interface Catalog extends ProductionCatalog { adminWorkspace: boolean; name: string; color: string; grants: string[]; policy: Policy; signedIn: boolean; tracks: Track[]; billingAvailable: boolean }
interface ProgressData { all: ProgressSummary; byTrack: Record<string, ProgressSummary> }
interface Domain { domain: string; total: number; correct: number; accuracy: number; unanswered?: number }
interface ProgressSummary {
  completed: number; passed: number; average: number; best: number; latest: number;
  questions: number; answered: number; correct: number; accuracy: number; flags: number; averageSeconds: number;
  attempts: ProgressAttempt[];
  months: ProgressMonth[];
  domains: Domain[];
  missed: { id: string; track: string; prompt: string; count: number; attempt: string }[];
  timing: {
    questionsTimed: number; totalMilliseconds: number; averageMilliseconds: number;
    slowest: { id: string; track: string; domain: string; prompt: string; count: number; averageMilliseconds: number }[];
  };
}
interface ReadinessSummary {
  average: number; readiness: string; threshold: number; domains: Domain[]; attemptCount: number;
  questions: number; period: string; trend: string;
}
interface Readiness {
  eligible: boolean; required: number; counts: { track: string; count: number }[];
  reports: {
    id: string; track: string; createdAt: string;
    snapshot: ReadinessSummary & { global?: { all: ReadinessSummary; recent: ReadinessSummary } };
  }[];
}
interface Question {
  id: string; domain: string; prompt: string; options: string[]; selected: number | null;
  correct?: number; explanation?: string; reference?: string;
}
interface ReviewQuestion extends Question {
  correct: number;
  explanation: string;
  studyResource?: { id: string; title: string; url: string };
}
type ExamTier = 'free' | 'subscription';
interface Attempt {
  tier: ExamTier;
  id: string; track: string; mode: 'study' | 'exam'; status: 'active' | 'submitted' | 'abandoned' | 'expired';
  count: number; cursor: number; deadline: string | null; answered: number; flagged: number[];
  question: Question; review?: ReviewQuestion[]; score: number | null; passingScore?: number; revision: number;
  startedAt: string; finishedAt: string | null;
}
type EmailReceipt =
  | { status: 'captured'; recipient: string; filename: string }
  | { status: 'accepted' };
interface History { id: string; track: string; status: Attempt['status']; score: number | null; count: number; startedAt: string }
interface BillingStatus {
  tenantPaidThrough: string | null;
  canCheckout: boolean;
  available: boolean;
  hasPaidAccess: boolean;
  canManage: boolean;
  subscribed: boolean;
  paidThrough: string | null;
  status: string | null;
  cancelAtPeriodEnd: boolean;
}
const emptyProgress: ProgressSummary = {
  completed: 0, passed: 0, average: 0, best: 0, latest: 0,
  questions: 0, answered: 0, correct: 0, accuracy: 0, flags: 0, averageSeconds: 0,
  attempts: [], months: [], domains: [], missed: [],
  timing: { questionsTimed: 0, totalMilliseconds: 0, averageMilliseconds: 0, slowest: [] }
};

type LearnerView = 'dashboard' | 'practice' | 'history' | 'readiness' | 'support' | 'feedback' | 'billing';

@Component({
  standalone: true,
  imports: [RouterLink, DatePipe, PercentPipe, ProgressChart, Support, FeedbackPage, FeedbackDialog],
  templateUrl: './simulator.html'
})
class Simulator {
  private readonly route = inject(ActivatedRoute);
  private readonly navigationSession = inject(NavigationSession);
  private readonly destroy = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  private readonly questionTimer = new QuestionTimer();
  private readonly setupHeading = viewChild<ElementRef<HTMLElement>>('setupHeading');
  private readonly certificationsHeading = viewChild<ElementRef<HTMLElement>>('certificationsHeading');
  private readonly questionHeading = viewChild<ElementRef<HTMLElement>>('questionHeading');
  private readonly historyHeading = viewChild<ElementRef<HTMLElement>>('historyHeading');
  private readonly dashboardHeading = viewChild<ElementRef<HTMLElement>>('dashboardHeading');
  private readonly reviewSummaries = viewChildren<ElementRef<HTMLElement>>('reviewSummary');
  private readonly missedReviewButtons = viewChildren<ElementRef<HTMLButtonElement>>('missedReviewButton');
  private readonly recentReviewButtons = viewChildren<ElementRef<HTMLButtonElement>>('recentReviewButton');
  readonly tenant = this.route.snapshot.paramMap.get('tenant') ?? '';
  readonly view: LearnerView = this.route.snapshot.data['view'] ?? 'dashboard';
  readonly catalog = signal<Catalog | null>(null);
  readonly billing = signal<BillingStatus | null>(null);
  readonly checkoutResult = this.route.snapshot.queryParamMap.get('checkout');
  readonly attempt = signal<Attempt | null>(null);
  readonly reviewQuestionId = signal<string | null>(null);
  readonly history = signal<History[] | null>(null);
  readonly historyStatusLabels: Record<History['status'], string> = {
    active: 'In progress',
    submitted: 'Completed',
    expired: 'Expired',
    abandoned: 'Abandoned'
  };
  readonly busy = signal(false);
  readonly error = signal('');
  readonly emailReceipt = signal<EmailReceipt | null>(null);
  readonly studyCount = signal(2);
  readonly now = signal(Date.now());
  readonly setup = signal<{ track: Track; mode: Attempt['mode']; tier: ExamTier } | null>(null);
  readonly progressData = signal<ProgressData | null>(null);
  readonly filter = signal('');
  readonly stats = computed(() => {
    const data = this.progressData();
    if (!data) return null;
    return this.filter() ? (data.byTrack[this.filter()] ?? emptyProgress) : data.all;
  });
  readonly trendChart = computed(() => trendOptions(this.stats()?.attempts ?? []));
  readonly monthlyChart = computed(() => monthlyOptions(this.stats()?.months ?? []));
  readonly readinessData = signal<Readiness | null>(null);
  readonly openReadiness = signal('');
  readonly readinessCards = computed(() => this.readinessData()?.reports.flatMap(report => {
    const { snapshot } = report;
    return [
      { report, variant: 'certification', summary: snapshot },
      ...(snapshot.global ? [
        { report, variant: 'all', summary: snapshot.global.all },
        { report, variant: 'recent', summary: snapshot.global.recent }
      ] : [])
    ];
  }) ?? []);
  readonly feedbackReceipt = signal<FeedbackEntry | null>(null);
  readonly contextFeedback = viewChild(FeedbackDialog);
  readonly editingAnswer = signal(false);
  readonly restartExamId = signal<string | null>(null);
  readonly activeExam = computed(() => this.history()?.find(item => item.status === 'active'));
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
    const onVisibilityChange = () => this.syncQuestionTimer();
    this.document.addEventListener('visibilitychange', onVisibilityChange);
    this.destroy.onDestroy(() => {
      clearInterval(timer);
      this.document.removeEventListener('visibilitychange', onVisibilityChange);
    });
    void this.run(async () => {
      await this.refresh();
      const catalog = this.catalog();
      if (catalog) this.studyCount.set(Math.min(2, catalog.policy.studyLimit));
      if (this.view === 'practice') {
        afterNextRender(() => this.certificationsHeading()?.nativeElement.focus(), { injector: this.injector });
      }
    });
  }

  endpoint(action: string, id?: string, query?: Record<string, string>) {
    return simulatorEndpoint(this.tenant, action, id, query);
  }

  emailReport(id: string) {
    return this.run(async () => {
      this.emailReceipt.set(await this.request<EmailReceipt>('report-email', { id }));
    });
  }

  private request<T>(action: string, body?: object, id?: string): Promise<T> {
    return simulatorRequest<T>(this.tenant, action, { body, id });
  }

  private async run(operation: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.syncQuestionTimer();
    this.error.set('');
    try {
      await operation();
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'The request failed.');
    } finally {
      this.busy.set(false);
      this.syncQuestionTimer();
    }
  }

  private syncQuestionTimer() {
    const current = this.attempt();
    this.questionTimer.setRunning(
      current?.mode === 'exam' && current.status === 'active' && !this.busy() && !this.document.hidden
    );
  }

  trackName(id: string) {
    return this.catalog()?.tracks.find(track => track.id === id)?.name ?? id;
  }

  trackIsSample(id: string) {
    return this.catalog()?.tracks.find(track => track.id === id)?.sample ?? false;
  }

  qualifyingCount(id: string) {
    return this.readinessData()?.counts.find(track => track.track === id)?.count ?? 0;
  }

  domainStrength(accuracy: number) {
    if (accuracy >= 80) return 'Strong';
    if (accuracy >= 60) return 'Developing';
    return 'Weak';
  }

  questionDuration(milliseconds: number) {
    if (milliseconds < 1000) return milliseconds < 100 ? '<0.1 s' : `${(milliseconds / 1000).toFixed(1)} s`;
    const seconds = Math.round(milliseconds / 1000);
    return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  }

  openSetup(track: Track, mode: Attempt['mode'], tier: ExamTier = 'free') {
    const selected = tier === 'subscription' && track.subscription ? { ...track, ...track.subscription } : track;
    this.setup.set({ track: selected, mode, tier });
    this.restartExamId.set(null);
    if (mode === 'study') this.studyCount.set(Math.min(2, selected.studyLimit));
    afterNextRender(() => this.setupHeading()?.nativeElement.focus(), { injector: this.injector });
  }

  backToCatalog() {
    this.clearSetup();
    afterNextRender(() => this.certificationsHeading()?.nativeElement.focus(), { injector: this.injector });
  }

  private clearSetup() {
    this.setup.set(null);
    this.restartExamId.set(null);
  }

  openBilling(action: 'billing-checkout' | 'billing-portal') {
    return this.run(async () => {
      const { url } = await this.request<{ url: string }>(action, {});
      this.document.location.assign(url);
    });
  }

  refreshBilling() {
    return this.run(async () => {
      await this.loadBilling();
    });
  }

  private async loadBilling() {
    this.billing.set(await this.request<BillingStatus>('billing-status'));
  }

  private async refresh() {
    const catalog = await loadSimulatorCatalog<Catalog>(this.tenant);
    this.catalog.set(catalog);
    if (!catalog.signedIn) return;

    if (this.view === 'dashboard') {
      const results = await Promise.allSettled([
        this.request<ProgressData>('progress').then(data => this.progressData.set(data)),
        this.request<History[]>('history').then(history => this.history.set(history))
      ]);
      const failure = results.find(result => result.status === 'rejected');
      if (failure) throw failure.reason;
    } else if (this.view === 'practice' || this.view === 'history') {
      this.history.set(await this.request<History[]>('history'));
    }
    if (this.view === 'billing') await this.loadBilling();
    if (this.view === 'readiness') {
      this.readinessData.set(await this.request('readiness'));
    }
    if (this.view === 'history') {
      afterNextRender(() => this.historyHeading()?.nativeElement.focus(), { injector: this.injector });
    }
  }

  enter() {
    return this.run(async () => {
      await this.request('session', {});
      this.navigationSession.refresh();
      await this.refresh();
    });
  }

  start(mode: Attempt['mode'], count = this.studyCount(), replaceId?: string) {
    return this.run(async () => {
      const track = this.attempt()?.track ?? this.setup()?.track.id;
      const tier = this.attempt()?.tier ?? this.setup()?.tier;
      this.showAttempt(await this.request<Attempt>('start', { mode, count, replaceId, track, tier }));
      this.restartExamId.set(null);
    });
  }

  private showAttempt(attempt: Attempt) {
    this.questionTimer.reset();
    this.emailReceipt.set(null);
    this.now.set(Date.now());
    this.attempt.set(attempt);
    this.reviewQuestionId.set(null);
    this.editingAnswer.set(false);
  }

  selectAnswer(index: number) {
    return this.update(this.editingAnswer() ? 'change-answer' : 'answer', index);
  }

  readonly answerLabel = answerLabel;

  reviewFlagged() {
    const first = this.attempt()?.flagged.at(0);
    if (first !== undefined) return this.update('move', first);
  }

  openAttempt(id: string, questionId?: string) {
    return this.run(async () => {
      const attempt = await this.request<Attempt>('attempt', undefined, id);
      const index = questionId === undefined ? -1 : attempt.review?.findIndex(item => item.id === questionId) ?? -1;
      if (questionId !== undefined && (attempt.score === null || index < 0)) {
        throw new Error('This question is unavailable in the saved exam review.');
      }
      this.showAttempt(attempt);
      if (questionId !== undefined) {
        this.reviewQuestionId.set(questionId);
        afterNextRender(() => {
          const summary = this.reviewSummaries()[index]?.nativeElement;
          summary?.focus({ preventScroll: true });
          summary?.scrollIntoView({ block: 'start' });
        }, { injector: this.injector });
      }
    });
  }

  update(operation: string, value?: number) {
    const active = this.attempt();
    if (!active) return;
    return this.run(async () => {
      const updated = await this.saveAttemptAction(active, operation, value);
      this.showAttempt(updated);
      this.confirmation.set(null);
      if (operation === 'move' && updated.status === 'active') {
        afterNextRender(() => this.questionHeading()?.nativeElement.focus(), { injector: this.injector });
      }
    });
  }

  private saveAttemptAction(attempt: Attempt, operation: string, value?: number) {
    return this.request<Attempt>('attempt', {
      id: attempt.id, revision: attempt.revision, operation, value,
      ...(attempt.mode === 'exam' && { timingMs: this.questionTimer.milliseconds })
    });
  }

  leave() {
    return this.run(async () => {
      const current = this.attempt();
      const reviewQuestionId = this.reviewQuestionId();
      if (current?.mode === 'exam') {
        if (current.status === 'active') await this.saveAttemptAction(current, 'save');
        if (this.view === 'practice') this.clearSetup();
      }
      this.questionTimer.reset();
      this.attempt.set(null);
      this.reviewQuestionId.set(null);
      this.emailReceipt.set(null);
      this.confirmation.set(null);
      await this.refresh();
      if (this.view === 'dashboard' && current?.mode === 'exam' && current.score !== null) {
        const data = this.stats();
        const missedIndex = data?.missed.findIndex(item => item.id === reviewQuestionId && item.attempt === current.id) ?? -1;
        const recentIndex = data?.attempts.findIndex(item => item.id === current.id) ?? -1;
        afterNextRender(() => {
          const target = this.missedReviewButtons()[missedIndex] ?? this.recentReviewButtons()[recentIndex] ?? this.dashboardHeading();
          target?.nativeElement.focus();
        }, { injector: this.injector });
      }
    });
  }
}

@Component({ selector: 'exam-root', standalone: true, imports: [AppNavigation, RouterOutlet], template: '<div class="acc-theme"><exam-app-navigation /><div class="focus-page"><router-outlet /></div></div>' })
class Root {}

const redirectToDashboard: RedirectFunction = ({ params, queryParams, fragment }) =>
  inject(Router).createUrlTree(['/t', params['tenant'], 'dashboard'], { queryParams, fragment: fragment ?? undefined });

bootstrapApplication(Root, { providers: [provideRouter([
  { path: '', component: Landing, title: 'Certification Practice' },
  { path: 'organizations', loadComponent: () => import('./organizations').then(module => module.Organizations), title: 'Organizations | Certification Practice' },
  { path: 't/:tenant/exam-history', component: Simulator, data: { view: 'history' }, title: 'Exam History | Certification Practice' },
  { path: 't/:tenant/practice', component: Simulator, data: { view: 'practice' }, title: 'Practice Exams | Certification Practice' },
  { path: 't/:tenant/dashboard', component: Simulator, data: { view: 'dashboard' }, title: 'Dashboard | Certification Practice' },
  { path: 't/:tenant/progress', pathMatch: 'full', redirectTo: redirectToDashboard },
  { path: 't/:tenant/billing', component: Simulator, data: { view: 'billing' }, title: 'Billing | Certification Practice' },
  { path: 't/:tenant/profile', loadComponent: () => import('./user-profile').then(module => module.UserProfile), title: 'My Profile | Certification Practice' },
  { path: 't/:tenant/readiness', component: Simulator, data: { view: 'readiness' }, title: 'Readiness Reports | Certification Practice' },
  { path: 't/:tenant/admin/certifications', loadComponent: () => import('./certification-management').then(module => module.CertificationManagement), title: 'Certifications | Certification Practice' },
  { path: 't/:tenant/admin/certification-access', loadComponent: () => import('./certification-roster').then(module => module.CertificationRoster), title: 'Certification access roster | Certification Practice' },
  { path: 't/:tenant/admin/questions', loadComponent: () => import('./admin-questions').then(module => module.AdminQuestions), title: 'Questions | Certification Practice' },
  { path: 't/:tenant/admin/users', loadComponent: () => import('./admin-users').then(module => module.AdminUsers), title: 'User management | Certification Practice' },
  { path: 't/:tenant/admin/roles', loadComponent: () => import('./admin-roles').then(module => module.AdminRoles), title: 'Role management | Certification Practice' },
  { path: 't/:tenant/admin/user-activity', loadComponent: () => import('./admin-user-activity').then(module => module.AdminUserActivity), title: 'User activity report | Certification Practice' },
  { path: 't/:tenant/admin/users/:userId/activity', loadComponent: () => import('./admin-user-activity').then(module => module.AdminUserActivity), title: 'User activity report | Certification Practice' },
  { path: 't/:tenant/admin/licenses', loadComponent: () => import('./tenant-licenses').then(module => module.TenantLicenses), title: 'Tenant licenses | Certification Practice' },
  { path: 't/:tenant/accept-invitation', loadComponent: () => import('./accept-invitation').then(module => module.AcceptInvitation), title: 'Accept invitation | Certification Practice' },
  { path: 't/:tenant/admin/permissions', loadComponent: () => import('./permission-management').then(module => module.PermissionManagement), title: 'Permission management | Certification Practice' },
  { path: 't/:tenant/admin', loadComponent: () => import('./admin-workspace').then(module => module.AdminWorkspace), title: 'Admin workspace | Certification Practice' },
  { path: 't/:tenant/support-queue/:ticketId', component: SupportQueue, title: 'Staff Ticket | Certification Practice' },
  { path: 't/:tenant/support-queue', component: SupportQueue, title: 'Support Queue | Certification Practice' },
  { path: 't/:tenant/support/:ticketId', component: Simulator, data: { view: 'support' }, title: 'Support Ticket | Certification Practice' },
  { path: 't/:tenant/support', component: Simulator, data: { view: 'support' }, title: 'Support | Certification Practice' },
  { path: 't/:tenant/feedback-queue/:feedbackId', component: FeedbackQueue, title: 'Feedback Detail | Certification Practice' },
  { path: 't/:tenant/feedback-queue', component: FeedbackQueue, title: 'Feedback Queue | Certification Practice' },
  { path: 't/:tenant/feedback/:feedbackId', component: Simulator, data: { view: 'feedback' }, title: 'Feedback Details | Certification Practice' },
  { path: 't/:tenant/feedback', component: Simulator, data: { view: 'feedback' }, title: 'Feedback | Certification Practice' },
  { path: 't/:tenant', pathMatch: 'full', redirectTo: redirectToDashboard },
  { path: '**', redirectTo: '' }
])] }).catch(console.error);
