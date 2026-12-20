import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { loadSimulatorCatalog, simulatorRequest } from './simulator-api';
import { NavigationSession } from './app-navigation';

interface Question {
  id: string; revision: number; archived: boolean; domain: string; difficulty: string;
  prompt: string; options: string[]; correct: number; certificationObjective?: string;
  objective?: string; explanation?: string; reference?: string;
}
interface Track { id: string; name: string; subscription: boolean }
interface Bank { items: Question[]; tracks: Track[]; domains: string[] }
interface Audit { operation: string; actor: string; created_at: string }

@Component({
  standalone: true,
  imports: [RouterLink, DatePipe],
  templateUrl: './admin-questions.html',
  styleUrl: './admin-questions.css'
})
export class AdminQuestions {
  private readonly params = toSignal(inject(ActivatedRoute).paramMap, { requireSync: true });
  private readonly session = inject(NavigationSession);
  readonly tenant = computed(() => this.params().get('tenant') ?? '');
  readonly access = signal<'checking' | 'ready' | 'forbidden' | 'unavailable'>('checking');
  readonly track = signal('isc2-cc');
  readonly tier = signal('free');
  readonly bank = signal<Bank | null>(null);
  readonly term = signal('');
  readonly domain = signal('');
  readonly difficulty = signal('');
  readonly status = signal('active');
  readonly page = signal(1);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly editorError = signal('');
  readonly message = signal('');
  readonly editor = signal<Question | null>(null);
  readonly audit = signal<Audit[]>([]);
  readonly auditLoading = signal(false);
  readonly refresh = signal(0);
  readonly filtered = computed(() => (this.bank()?.items ?? []).filter(q =>
    (this.status() === 'all' || q.archived === (this.status() === 'archived')) &&
    (!this.domain() || q.domain === this.domain()) &&
    (!this.difficulty() || (q.difficulty || 'unassigned') === this.difficulty()) &&
    (!this.term() || [q.id, q.prompt, q.domain, q.objective, q.certificationObjective].join(' ').toLowerCase().includes(this.term().trim().toLowerCase()))
  ));
  readonly pages = computed(() => Math.max(1, Math.ceil(this.filtered().length / 20)));
  readonly items = computed(() => this.filtered().slice((this.page() - 1) * 20, this.page() * 20));
  readonly paidAvailable = computed(() => this.bank()?.tracks.find(t => t.id === this.track())?.subscription ?? false);
  readonly trackName = computed(() => this.bank()?.tracks.find(t => t.id === this.track())?.name ?? '');

  constructor() {
    effect(onCleanup => {
      const tenant = this.tenant();
      this.session.revision();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      this.access.set('checking');
      this.bank.set(null);
      this.editor.set(null);
      this.busy.set(false);
      this.auditLoading.set(false);
      this.error.set('');
      this.message.set('');
      this.track.set('isc2-cc');
      this.tier.set('free');
      void this.check(tenant, controller.signal);
    });
    effect(onCleanup => {
      if (this.access() !== 'ready') return;
      const tenant = this.tenant(), track = this.track(), tier = this.tier();
      this.refresh();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      this.loading.set(true);
      this.error.set('');
      this.page.set(1);
      void this.load(tenant, track, tier, controller.signal);
    });
  }
  private async check(tenant: string, signal: AbortSignal) {
    try {
      await loadSimulatorCatalog(tenant, signal);
      const staff = await simulatorRequest<{ permissions: string[] }>(tenant, 'support-staff-session', { signal });
      if (!signal.aborted) this.access.set(staff.permissions.includes('admin.questions.manage') ? 'ready' : 'forbidden');
    } catch { if (!signal.aborted) this.access.set('unavailable'); }
  }
  private async load(tenant: string, track: string, tier: string, signal: AbortSignal) {
    try {
      const result = await simulatorRequest<Bank>(tenant, 'admin-questions', { query: { track, tier }, signal });
      if (!signal.aborted) this.bank.set(result);
    } catch (e) {
      if (!signal.aborted) { this.bank.set(null); this.error.set((e as Error).message); }
    } finally { if (!signal.aborted) this.loading.set(false); }
  }
  selectTrack(value: string) {
    this.bank.update(b => b ? { ...b, items: [], domains: [] } : null);
    this.editor.set(null); this.track.set(value); this.tier.set('free'); this.domain.set(''); this.page.set(1);
  }
  selectTier(value: string) {
    this.bank.update(b => b ? { ...b, items: [], domains: [] } : null);
    this.editor.set(null); this.tier.set(value); this.domain.set(''); this.page.set(1);
  }
  create() {
    this.editorError.set(''); this.audit.set([]);
    this.editor.set({ id: '', revision: 0, archived: false, domain: this.domain() || this.bank()?.domains[0] || '',
      difficulty: 'medium', prompt: '', options: ['', '', '', ''], correct: -1 });
  }
  async edit(q: Question) {
    this.editorError.set(''); this.audit.set([]);
    const copy = { ...q, options: [...q.options] };
    this.editor.set(copy);
    this.auditLoading.set(true);
    try {
      const result = await simulatorRequest<{ item: Question; audit: Audit[] }>(this.tenant(), 'admin-questions', { id: q.id, query: { track: this.track(), tier: this.tier() } });
      if (this.editor()?.id === q.id && this.editor() === copy) { this.editor.set(result.item); this.audit.set(result.audit); }
    } catch (e) { if (this.editor() === copy) this.editorError.set((e as Error).message); }
    finally { if (this.editor()?.id === q.id) this.auditLoading.set(false); }
  }
  retry() { this.refresh.update(v => v + 1); }
  close() { if (!this.busy()) this.editor.set(null); }
  update(field: keyof Question, value: string | number) {
    this.editor.update(q => q ? { ...q, [field]: value } : q);
  }
  option(index: number, value: string) {
    this.editor.update(q => q ? { ...q, options: q.options.map((v, i) => i === index ? value : v) } : q);
  }
  addOption() { this.editor.update(q => q && q.options.length < 6 ? { ...q, options: [...q.options, ''] } : q); }
  removeOption(index: number) {
    this.editor.update(q => q && q.options.length > 2 ? { ...q, options: q.options.filter((_, i) => i !== index), correct: q.correct === index ? -1 : q.correct > index ? q.correct - 1 : q.correct } : q);
  }
  async save(event: Event, operation: 'create' | 'edit' | 'archive' | 'restore') {
    event.preventDefault();
    const q = this.editor();
    if (this.busy() || !q) return;
    const tenant = this.tenant(), track = this.track(), tier = this.tier();
    this.busy.set(true); this.editorError.set('');
    try {
      await simulatorRequest(tenant, 'admin-questions', { body: { ...q, track, tier, operation } });
      if (tenant === this.tenant() && track === this.track() && tier === this.tier()) {
        this.editor.set(null); this.message.set(operation === 'archive' ? 'Question archived.' : operation === 'restore' ? 'Question restored.' : 'Question saved.');
        this.refresh.update(v => v + 1);
      }
    } catch (e) { if (tenant === this.tenant() && track === this.track() && tier === this.tier()) this.editorError.set((e as Error).message); }
    finally { if (tenant === this.tenant() && track === this.track() && tier === this.tier()) this.busy.set(false); }
  }
}
