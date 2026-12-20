import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { loadSimulatorCatalog, simulatorRequest } from './simulator-api';

interface Certification {
  slug: string; id: string | null; builtin: boolean; archived: boolean; questionCount: number;
  name: string; description: string; difficulty: string; passingScore: number; studyHours: number;
  examMinutes: number | null; objectives: string; objectivesUrl: string; showObjectives: boolean; showObjectivesUrl: boolean;
}
const empty = (): Certification => ({
  slug: '', id: null, builtin: false, archived: false, questionCount: 0, name: '', description: '',
  difficulty: 'Intermediate', passingScore: 70, studyHours: 40, examMinutes: null,
  objectives: '', objectivesUrl: '', showObjectives: false, showObjectivesUrl: false
});

@Component({
  standalone: true, imports: [FormsModule, RouterLink],
  templateUrl: './certification-management.html', styleUrl: './certification-management.css'
})
export class CertificationManagement {
  private readonly params = toSignal(inject(ActivatedRoute).paramMap, { requireSync: true });
  readonly tenant = computed(() => this.params().get('tenant') ?? '');
  readonly state = signal<'loading' | 'ready' | 'forbidden' | 'signed-out' | 'error'>('loading');
  readonly items = signal<Certification[]>([]);
  readonly allowed = signal(false);
  readonly query = signal('');
  readonly error = signal('');
  readonly notice = signal('');
  readonly saving = signal(false);
  readonly form = signal<Certification | null>(null);
  readonly creating = signal(false);
  readonly confirm = signal<Certification | null>(null);
  readonly visible = computed(() => {
    const term = this.query().trim().toLowerCase();
    return this.items().filter(item => [item.name, item.slug, item.id, item.description, item.difficulty]
      .some(value => value?.toLowerCase().includes(term)));
  });
  constructor() {
    effect(onCleanup => {
      const tenant = this.tenant();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      this.form.set(null); this.confirm.set(null); this.query.set(''); this.notice.set(''); this.saving.set(false);
      void this.load(tenant, controller.signal);
    });
  }
  private async load(tenant: string, signal?: AbortSignal) {
    this.state.set('loading'); this.allowed.set(false); this.items.set([]); this.error.set('');
    const active = () => !signal?.aborted && tenant === this.tenant();
    try {
      await loadSimulatorCatalog(tenant, signal);
      const staff = await simulatorRequest<{signedIn: boolean; permissions: string[]}>(tenant, 'support-staff-session', { signal });
      if (!active()) return;
      if (!staff.signedIn || !staff.permissions.includes('admin.certifications.read')) {
        this.state.set(staff.signedIn ? 'forbidden' : 'signed-out'); return;
      }
      const result = await simulatorRequest<{ items: Certification[] }>(tenant, 'admin-certifications', { signal });
      if (!active()) return;
      this.items.set(result.items); this.allowed.set(staff.permissions.includes('admin.certifications.manage')); this.state.set('ready');
    } catch (error) {
      if (active()) { this.state.set('error'); this.error.set(error instanceof Error ? error.message : 'Could not load certifications.'); }
    }
  }
  reload() { void this.load(this.tenant()); }
  begin(item?: Certification) {
    this.error.set(''); this.notice.set(''); this.confirm.set(null);
    this.creating.set(!item); this.form.set(item ? { ...item } : empty());
  }
  generateSlug() {
    const item = this.form();
    if (item && this.creating()) item.slug = item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 100).replace(/-$/, '');
  }
  async copy(value: string) {
    try { await navigator.clipboard.writeText(value); this.notice.set('Identifier copied.'); }
    catch { this.notice.set('Could not copy. Select the identifier to copy it manually.'); }
  }
  async save(operation: 'create' | 'update' | 'archive' | 'restore', item: Certification) {
    if (this.saving() || !this.allowed()) return;
    const tenant = this.tenant();
    this.saving.set(true); this.error.set(''); this.notice.set('');
    try {
      await simulatorRequest(tenant, 'admin-certifications', { body: { ...item, operation } });
      if (tenant !== this.tenant()) return;
      this.form.set(null); this.confirm.set(null); this.notice.set('Certification saved.');
      await this.load(tenant);
    } catch (error) {
      if (tenant === this.tenant()) this.error.set(error instanceof Error ? error.message : 'Could not save certification.');
    } finally { if (tenant === this.tenant()) this.saving.set(false); }
  }
}
