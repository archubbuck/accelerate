import { Component, computed, effect, ElementRef, inject, Injectable, signal, untracked, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, type IsActiveMatchOptions } from '@angular/router';
import { filter, map, tap } from 'rxjs';
import type { ProductionCatalog } from './production-auth';
import { ProductionSignIn } from './production-sign-in';
import { loadSimulatorCatalog, simulatorRequest } from './simulator-api';
import { filterNavigation, permittedNavigation } from './navigation-registry';

interface NavigationCatalog extends ProductionCatalog {
  name: string;
  signedIn: boolean;
  billingAvailable: boolean;
  staffPermissions: string[];
}

@Injectable({ providedIn: 'root' })
export class NavigationSession {
  private readonly version = signal(0);
  readonly revision = this.version.asReadonly();
  refresh() { this.version.update(value => value + 1); }
}

@Component({
  selector: 'exam-app-navigation',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, ProductionSignIn, NgTemplateOutlet],
  templateUrl: './app-navigation.html',
  styleUrl: './app-navigation.css',
  host: { '(document:keydown)': 'shortcut($event)' }
})
export class AppNavigation {
  private readonly router = inject(Router);
  private readonly session = inject(NavigationSession);
  private readonly drawer = viewChild<ElementRef<HTMLDialogElement>>('drawer');
  private readonly drawerSearch = viewChild<ElementRef<HTMLInputElement>>('drawerSearch');
  readonly drawerOpen = signal(false);
  readonly collapsed = signal(false);
  readonly sidebarQuery = signal('');
  readonly drawerQuery = signal('');
  readonly folded = signal<ReadonlySet<string>>(new Set());
  readonly tenant = toSignal(this.router.events.pipe(
    filter(event => event instanceof NavigationEnd),
    tap(() => { this.closeDrawer(); this.sidebarQuery.set(''); }),
    map(() => this.router.routerState.snapshot.root.firstChild?.paramMap.get('tenant') ?? '')
  ), { initialValue: '' });
  readonly adminTenants = signal<{ slug: string; name: string }[]>([]);
  readonly catalog = signal<NavigationCatalog | null>(null);
  readonly groups = computed(() => permittedNavigation(this.catalog()));
  readonly sidebarGroups = computed(() => filterNavigation(this.groups(), this.sidebarQuery()));
  readonly drawerGroups = computed(() => filterNavigation(this.groups(), this.drawerQuery()));
  readonly count = computed(() => this.groups().reduce((total, group) => total + group.items.length, 0));
  readonly sectionMatch: IsActiveMatchOptions = {
    paths: 'subset', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored'
  };
  readonly exactMatch: IsActiveMatchOptions = { ...this.sectionMatch, paths: 'exact' };

  constructor() {
    effect(onCleanup => {
      const tenant = this.tenant();
      this.session.revision();
      this.catalog.set(null);
      this.adminTenants.set([]);
      untracked(() => this.closeDrawer());
      this.sidebarQuery.set('');
      this.folded.set(new Set());
      if (!tenant) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void this.load(tenant, controller.signal);
    });
  }

  toggleGroup(id: string) {
    this.folded.update(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  openDrawer(group?: string, search = false) {
    if (!this.groups().length) return;
    const dialog = this.drawer()?.nativeElement;
    if (!dialog || dialog.open) return;
    this.drawerQuery.set('');
    // Opening the full directory always exposes every allowed group.
    this.folded.set(new Set());
    dialog.showModal();
    this.drawerOpen.set(true);
    if (search) this.drawerSearch()?.nativeElement.focus();
    if (group) requestAnimationFrame(() => {
      if (dialog.open) dialog.querySelector('[data-nav-group="' + group + '"]')?.scrollIntoView({ block: 'start' });
    });
  }

  closeDrawer() {
    const dialog = this.drawer()?.nativeElement;
    if (dialog?.open) dialog.close();
    this.drawerOpen.set(false);
    this.drawerQuery.set('');
  }

  shortcut(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && this.groups().length) {
      // Do not place a second modal over an existing editor or active dialog.
      if (document.querySelector('dialog[open]') && !this.drawerOpen()) return;
      event.preventDefault();
      if (this.drawerOpen()) this.drawerSearch()?.nativeElement.focus();
      else this.openDrawer(undefined, true);
    }
  }

  switchTenant(value: string) {
    if (value !== this.tenant() && this.adminTenants().some(item => item.slug === value)) {
      this.closeDrawer();
      void this.router.navigate(['/t', value, 'admin']);
    }
  }

  private async load(tenant: string, signal: AbortSignal) {
    try {
      const catalog = await loadSimulatorCatalog<NavigationCatalog>(tenant, signal);
      if (signal.aborted) return;
      this.catalog.set(catalog);
      if (catalog.publishableKey && catalog.identitySignedIn && (catalog.signedIn || catalog.staffPermissions.length)) {
        void simulatorRequest(tenant, 'profile-session', { body: { operation: 'start' }, signal }).catch(() => undefined);
      }
      if (catalog.publishableKey && catalog.staffPermissions.includes('admin.dashboard.read')) {
        const tenants = await simulatorRequest<{ slug: string; name: string }[]>(tenant, 'admin-tenants', { signal });
        if (!signal.aborted) this.adminTenants.set(tenants);
      }
    } catch {
      // The routed page owns its load and retry messages.
    }
  }
}
