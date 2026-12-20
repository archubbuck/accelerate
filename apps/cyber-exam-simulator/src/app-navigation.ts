import { Component, effect, ElementRef, inject, Injectable, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, type IsActiveMatchOptions } from '@angular/router';
import { filter, map, tap } from 'rxjs';
import type { ProductionCatalog } from './production-auth';
import { ProductionSignIn } from './production-sign-in';
import { loadSimulatorCatalog, simulatorRequest } from './simulator-api';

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

  refresh() {
    this.version.update(value => value + 1);
  }
}

@Component({
  selector: 'exam-app-navigation',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, ProductionSignIn],
  templateUrl: './app-navigation.html',
  styleUrl: './app-navigation.css',
  host: { '(document:pointerdown)': 'dismissOutside($event)' }
})
export class AppNavigation {
  private readonly router = inject(Router);
  private readonly session = inject(NavigationSession);
  readonly menuOpen = signal(false);
  readonly tenant = toSignal(this.router.events.pipe(
    filter(event => event instanceof NavigationEnd),
    tap(() => this.menuOpen.set(false)),
    map(() => this.router.routerState.snapshot.root.firstChild?.paramMap.get('tenant') ?? '')
  ), { initialValue: '' });
  readonly adminTenants = signal<{ slug: string; name: string }[]>([]);
  private readonly navigation = viewChild<ElementRef<HTMLElement>>('navigation');
  readonly catalog = signal<NavigationCatalog | null>(null);
  readonly sectionMatch: IsActiveMatchOptions = {
    paths: 'subset', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored'
  };
  readonly exactMatch: IsActiveMatchOptions = { ...this.sectionMatch, paths: 'exact' };
  readonly learnerLinks = [
    { path: 'exam-history', label: 'Exam History' },
    { path: 'practice', label: 'Practice exams' },
    { path: 'readiness', label: 'Readiness reports' },
    { path: 'support', label: 'Support' },
    { path: 'feedback', label: 'Feedback' }
  ];
  readonly staffLinks = [
    { path: 'admin', label: 'Insights', permission: 'admin.dashboard.read' },
    { path: 'admin/questions', label: 'Questions', permission: 'admin.questions.manage' },
    { path: 'admin/users', label: 'User management', permission: 'admin.users.read' },
    { path: 'admin/user-activity', label: 'User activity', permission: 'admin.users.read' },
    { path: 'admin/roles', label: 'Role management', permission: 'admin.roles.manage' },
    { path: 'admin/licenses', label: 'Tenant licenses', permission: 'admin.users.manage' },
    { path: 'admin/certifications', label: 'Certifications', permission: 'admin.certifications.read' },
    { path: 'admin/certification-access', label: 'Certification access roster', permission: 'admin.certifications.read' },
    { path: 'admin/permissions', label: 'Permission management', permission: 'admin.dashboard.read' },
    { path: 'support-queue', label: 'Support queue', permission: 'support.read' },
    { path: 'feedback-queue', label: 'Feedback review', permission: 'feedback.review' }
  ];

  constructor() {
    effect(onCleanup => {
      const tenant = this.tenant();
      this.session.revision();
      this.catalog.set(null);
      this.adminTenants.set([]);
      if (!tenant) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void this.load(tenant, controller.signal);
    });
  }

  dismissOutside(event: PointerEvent) {
    const navigation = this.navigation()?.nativeElement;
    if (this.menuOpen() && navigation && !event.composedPath().includes(navigation)) {
      this.menuOpen.set(false);
    }
  }

  selectMenuLink(event: MouseEvent) {
    if (event.target instanceof Element && event.target.closest('a')) this.menuOpen.set(false);
  }

  closeMenu(event: Event, button: HTMLButtonElement) {
    if (!this.menuOpen()) return;
    event.preventDefault();
    this.menuOpen.set(false);
    button.focus();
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
