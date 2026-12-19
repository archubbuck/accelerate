import { Component, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { NavigationSession } from './app-navigation';
import { loadSimulatorCatalog, simulatorRequest } from './simulator-api';
import { loadProductionAuth, type ProductionCatalog } from './production-auth';

@Component({
  standalone: true,
  template: `
    <main class="content">
      <section class="panel">
        <h1>Accept learner invitation</h1>
        @if (error()) { <p class="notice error" role="alert">{{ error() }}</p> }
        @if (token) {
          @if (catalog(); as current) {
            @if (current.publishableKey && !current.identitySignedIn) {
              <p>Sign in or create an account using the email that received this invitation.</p>
              <div class="controls">
                <button type="button" [disabled]="busy()" (click)="authenticate(current.publishableKey)">Sign in to accept</button>
                <button class="secondary" type="button" [disabled]="busy()" (click)="authenticate(current.publishableKey, true)">Create account</button>
              </div>
            } @else {
              <p>Accept the invitation to join this tenant as a learner.</p>
              <button type="button" [disabled]="busy()" (click)="accept()">Accept invitation</button>
            }
          } @else if (!error()) {
            <p role="status">Checking sign-in…</p>
          }
        } @else {
          <p>Open the invitation link provided by your administrator.</p>
        }
      </section>
    </main>
  `
})
export class AcceptInvitation implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly navigationSession = inject(NavigationSession);
  private readonly tenant = this.route.snapshot.paramMap.get('tenant') ?? '';
  private readonly storageKey = `exam-invitation:${this.tenant}`;
  readonly token = this.route.snapshot.fragment || sessionStorage.getItem(this.storageKey) || '';
  readonly busy = signal(false);
  readonly error = signal('');
  readonly catalog = signal<ProductionCatalog | null>(null);

  async ngOnInit() {
    if (!this.token) return;
    try {
      this.catalog.set(await loadSimulatorCatalog(this.tenant));
    } catch {
      this.error.set('Could not check your sign-in. Reload the page to try again.');
    }
  }

  async authenticate(key: string, create = false) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      sessionStorage.setItem(this.storageKey, this.token);
      const clerk = await loadProductionAuth(key);
      const returnUrl = `/t/${encodeURIComponent(this.tenant)}/accept-invitation`;
      if (create) clerk.openSignUp({ forceRedirectUrl: returnUrl, signInForceRedirectUrl: returnUrl });
      else clerk.openSignIn({ forceRedirectUrl: returnUrl, signUpForceRedirectUrl: returnUrl });
    } catch {
      this.error.set('Could not contact the sign-in service. Try again.');
    } finally {
      this.busy.set(false);
    }
  }

  async accept() {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await simulatorRequest(this.tenant, 'accept-invitation', { body: { token: this.token } });
      sessionStorage.removeItem(this.storageKey);
      this.navigationSession.refresh();
      await this.router.navigate(['/t', this.tenant, 'dashboard'], { replaceUrl: true });
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Could not accept the invitation.');
    } finally {
      this.busy.set(false);
    }
  }
}
