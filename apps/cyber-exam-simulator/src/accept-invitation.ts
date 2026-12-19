import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { NavigationSession } from './app-navigation';
import { simulatorRequest } from './simulator-api';

@Component({
  standalone: true,
  template: `
    <main class="content">
      <section class="panel">
        <h1>Accept learner invitation</h1>
        @if (error()) { <p class="notice error" role="alert">{{ error() }}</p> }
        @if (token) {
          <p>Accept to enter this tenant’s Preview portal as a learner.</p>
          <button type="button" [disabled]="busy()" (click)="accept()">Accept invitation</button>
        } @else {
          <p>Open the invitation link provided by your administrator.</p>
        }
      </section>
    </main>
  `
})
export class AcceptInvitation {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly navigationSession = inject(NavigationSession);
  readonly token = this.route.snapshot.fragment ?? '';
  readonly busy = signal(false);
  readonly error = signal('');

  async accept() {
    if (this.busy()) return;
    const tenant = this.route.snapshot.paramMap.get('tenant') ?? '';
    this.busy.set(true);
    this.error.set('');
    try {
      await simulatorRequest(tenant, 'accept-invitation', { body: { token: this.token } });
      this.navigationSession.refresh();
      await this.router.navigate(['/t', tenant, 'dashboard'], { replaceUrl: true });
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Could not accept the invitation.');
    } finally {
      this.busy.set(false);
    }
  }
}
