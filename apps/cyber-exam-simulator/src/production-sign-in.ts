import { Component, input, signal } from '@angular/core';
import { loadProductionAuth } from './production-auth';
import { simulatorRequest } from './simulator-api';

@Component({
  selector: 'exam-production-sign-in',
  standalone: true,
  template: `
    <button class="secondary" type="button" [disabled]="busy()" (click)="changeSession()">
      {{ signedIn() ? 'Sign out' : 'Sign in' }}
    </button>
    @if (error()) { <p class="notice error" role="alert">{{ error() }}</p> }
  `
})
export class ProductionSignIn {
  readonly publishableKey = input.required<string>();
  readonly signedIn = input(false);
  readonly tenant = input('');
  readonly busy = signal(false);
  readonly error = signal('');

  async changeSession() {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const clerk = await loadProductionAuth(this.publishableKey());
      if (this.signedIn()) {
        if (this.tenant()) {
          await simulatorRequest(this.tenant(), 'profile-session', {
            body: { operation: 'end' }, signal: AbortSignal.timeout(2000)
          }).catch(() => undefined);
        }
        await clerk.signOut({ redirectUrl: window.location.pathname.split('/').slice(0, 3).join('/') });
      } else {
        const returnUrl = new URL(window.location.href);
        returnUrl.searchParams.delete('__clerk_ticket');
        clerk.openSignIn({ forceRedirectUrl: returnUrl.pathname + returnUrl.search });
      }
    } catch {
      this.error.set('Could not contact the sign-in service. Try again.');
    } finally {
      this.busy.set(false);
    }
  }
}
