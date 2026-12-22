import { Component, DestroyRef, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { loadAccountConfiguration, loadAccountOrganizations, type AccountOrganization } from './account-api';
import { loadProductionAuth } from './production-auth';
import { ProductionSignIn } from './production-sign-in';

type State =
  | { kind: 'loading' | 'signed-out' | 'error' }
  | { kind: 'ready'; organizations: AccountOrganization[]; publishableKey?: string };

@Component({
  standalone: true,
  imports: [RouterLink, ProductionSignIn],
  template: `
    <main class="content">
      <a routerLink="/">Certification Practice</a>
      <h1>Choose your organization</h1>
      @let current = state();
      @switch (current.kind) {
        @case ('loading') { <p role="status">Loading your organizations…</p> }
        @case ('signed-out') { <p>Return to the <a routerLink="/">home page</a> to sign in.</p> }
        @case ('error') {
          <p class="notice error" role="alert">Could not load your organizations.</p>
          <button type="button" (click)="load()">Try again</button>
        }
        @case ('ready') {
          @if (current.organizations.length) {
            @if (!current.publishableKey) { <p>Choose an organization to enter the preview.</p> }
            <div class="grid">
              @for (organization of current.organizations; track organization.slug) {
                <a class="panel tenant" [routerLink]="destination(organization)"><strong>{{ organization.name }}</strong></a>
              }
            </div>
          } @else {
            <p>Your account has no organization access. Contact your organization’s administrator to get access.</p>
          }
          @if (current.publishableKey; as key) {
            <exam-production-sign-in [publishableKey]="key" [signedIn]="true" />
          }
        }
      }
    </main>
  `,
  styles: ['h1 { margin-block-start: 1rem; }']
})
export class Organizations {
  private readonly router = inject(Router);
  private readonly controller = new AbortController();
  readonly state = signal<State>({ kind: 'loading' });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.controller.abort());
    void this.load();
  }

  destination(organization: AccountOrganization) {
    if (organization.workspace === 'admin') return ['/t', organization.slug, 'admin'];
    if (organization.workspace === 'support') return ['/t', organization.slug, 'support-queue'];
    return ['/t', organization.slug, 'dashboard'];
  }

  async load() {
    const { signal: abort } = this.controller;
    this.state.set({ kind: 'loading' });
    try {
      const config = await loadAccountConfiguration(abort);
      if ('previewOrganizations' in config) {
        this.state.set({ kind: 'ready', organizations: config.previewOrganizations });
        return;
      }
      const clerk = await loadProductionAuth(config.publishableKey);
      const token = await clerk.session?.getToken();
      if (abort.aborted) return;
      if (!token) {
        this.state.set({ kind: 'signed-out' });
        return;
      }
      const { organizations } = await loadAccountOrganizations(token, abort);
      if (abort.aborted) return;
      if (organizations.length === 1) {
        await this.router.navigate(this.destination(organizations[0]), { replaceUrl: true });
      } else {
        this.state.set({ kind: 'ready', organizations, publishableKey: config.publishableKey });
      }
    } catch {
      if (!abort.aborted) this.state.set({ kind: 'error' });
    }
  }
}
