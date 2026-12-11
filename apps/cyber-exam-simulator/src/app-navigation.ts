import { Component, effect, inject, Injectable, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, type IsActiveMatchOptions } from '@angular/router';
import { filter, map } from 'rxjs';
import type { ProductionCatalog } from './production-auth';
import { ProductionSignIn } from './production-sign-in';
import { loadSimulatorCatalog } from './simulator-api';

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
  styleUrl: './app-navigation.css'
})
export class AppNavigation {
  private readonly router = inject(Router);
  private readonly session = inject(NavigationSession);
  readonly tenant = toSignal(this.router.events.pipe(
    filter(event => event instanceof NavigationEnd),
    map(() => this.router.routerState.snapshot.root.firstChild?.paramMap.get('tenant') ?? '')
  ), { initialValue: '' });
  readonly catalog = signal<NavigationCatalog | null>(null);
  readonly sectionMatch: IsActiveMatchOptions = {
    paths: 'subset', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored'
  };
  readonly homeMatch: IsActiveMatchOptions = { ...this.sectionMatch, paths: 'exact' };
  readonly learnerLinks = [
    { path: '', label: 'Home' },
    { path: 'exam-history', label: 'Exam History' },
    { path: 'progress', label: 'Progress' },
    { path: 'readiness', label: 'Readiness reports' },
    { path: 'support', label: 'Support' },
    { path: 'feedback', label: 'Feedback' }
  ];
  readonly staffLinks = [
    { path: 'admin', label: 'Admin workspace', permission: 'admin.dashboard.read' },
    { path: 'support-queue', label: 'Support queue', permission: 'support.read' },
    { path: 'feedback-queue', label: 'Feedback review', permission: 'feedback.review' }
  ];

  constructor() {
    effect(onCleanup => {
      const tenant = this.tenant();
      this.session.revision();
      this.catalog.set(null);
      if (!tenant) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void this.load(tenant, controller.signal);
    });
  }

  private async load(tenant: string, signal: AbortSignal) {
    try {
      const catalog = await loadSimulatorCatalog<NavigationCatalog>(tenant, signal);
      if (!signal.aborted) this.catalog.set(catalog);
    } catch {
      // The routed page owns its load and retry messages.
    }
  }
}
