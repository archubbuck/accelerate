import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { NavigationSession } from './app-navigation';
import { loadSimulatorCatalog, simulatorRequest } from './simulator-api';

interface Role { id: string; name: string }
interface Permission { key: string; name: string; description: string; roles: string[] }
interface PermissionCatalog { roles: Role[]; permissions: Permission[] }

@Component({
  standalone: true,
  imports: [RouterLink],
  templateUrl: './permission-management.html',
  styleUrl: './permission-management.css'
})
export class PermissionManagement {
  private readonly params = toSignal(inject(ActivatedRoute).paramMap, { requireSync: true });
  private readonly session = inject(NavigationSession);
  private readonly revision = signal(0);
  readonly tenant = computed(() => this.params().get('tenant') ?? '');
  readonly catalog = signal<PermissionCatalog | null>(null);
  readonly phase = signal<'loading' | 'signed-out' | 'forbidden' | 'error' | 'ready'>('loading');
  readonly error = signal('');
  readonly search = signal('');
  readonly role = signal('all');
  readonly matching = computed(() => {
    const catalog = this.catalog();
    const query = this.search().trim().toLowerCase();
    const role = this.role();
    if (!catalog) return [];
    return catalog.permissions.filter(permission =>
      (role === 'all' || permission.roles.includes(role)) &&
      (!query || [permission.key, permission.name, permission.description,
        ...catalog.roles.filter(item => permission.roles.includes(item.id)).map(item => item.name)]
        .some(value => value.toLowerCase().includes(query)))
    );
  });

  constructor() {
    effect(onCleanup => {
      const tenant = this.tenant();
      this.session.revision();
      this.revision();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      this.catalog.set(null);
      this.search.set('');
      this.role.set('all');
      this.phase.set('loading');
      void this.load(tenant, controller.signal);
    });
  }

  reload() { this.revision.update(value => value + 1); }

  clearFilters() { this.search.set(''); this.role.set('all'); }

  roleName(id: string) { return this.catalog()?.roles.find(role => role.id === id)?.name ?? id; }

  private async load(tenant: string, signal: AbortSignal) {
    try {
      await loadSimulatorCatalog(tenant, signal);
      const session = await simulatorRequest<{ signedIn: boolean; permissions: string[] }>(tenant, 'support-staff-session', { signal });
      if (signal.aborted) return;
      if (!session.signedIn) { this.phase.set('signed-out'); return; }
      if (!session.permissions.includes('admin.dashboard.read')) { this.phase.set('forbidden'); return; }
      const catalog = await simulatorRequest<PermissionCatalog>(tenant, 'admin-permissions', { signal });
      if (signal.aborted) return;
      this.catalog.set(catalog);
      this.phase.set('ready');
    } catch (error) {
      if (signal.aborted) return;
      this.error.set(error instanceof Error ? error.message : 'Could not load permissions.');
      this.phase.set('error');
    }
  }
}
