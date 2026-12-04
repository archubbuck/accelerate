import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, DestroyRef, inject, signal } from '@angular/core';
import { registerAdminConsole } from '../../../packages/ui/src/admin-console';
import { AdminSession } from './admin-session';

@Component({
  selector: 'app-admin',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (session.client(); as client) {
      <div class="acc-shell-content admin-session-controls">
        <button type="button" class="acc-button" data-variant="secondary" (click)="session.disconnect()">Sign out</button>
      </div>
      <acc-admin-console [client]="client"></acc-admin-console>
    } @else {
      <section class="acc-shell-content" aria-labelledby="admin-heading">
        <div class="acc-card admin-sign-in">
          <h1 id="admin-heading">Administration</h1>
          <form (submit)="connect($event, key)">
            <div class="acc-field">
              <label for="workbranch-admin-key">Workbranch access key</label>
              <input class="acc-field-input" #key id="workbranch-admin-key" type="password"
                autocomplete="off" spellcheck="false" required maxlength="64" [disabled]="busy()">
            </div>
            <button class="acc-button" type="submit" [disabled]="busy()">Sign in</button>
          </form>
          <p role="status">{{ feedback() }}</p>
        </div>
      </section>
    }
  `,
  styles: `
    :host { display: block; flex: 1; min-block-size: 0; overflow: auto; }
    .admin-session-controls { display: flex; justify-content: end; padding-block-end: 0; }
    .admin-sign-in { max-inline-size: 30rem; }
    .admin-sign-in h1 { margin-block-start: 0; }
    .admin-sign-in form { display: grid; gap: var(--acc-space-3); }
    .admin-sign-in button { justify-self: start; }
    .admin-sign-in [role="status"]:empty { display: none; }
  `,
})
export class AdminComponent {
  readonly session = inject(AdminSession);
  readonly feedback = signal('');
  readonly busy = signal(false);
  private readonly lifetime = new AbortController();

  constructor() {
    registerAdminConsole();
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }

  async connect(event: Event, input: HTMLInputElement): Promise<void> {
    event.preventDefault();
    if (this.busy()) return;
    const token = input.value.trim();
    input.value = '';
    if (!token) return;
    this.busy.set(true);
    this.feedback.set('Checking access…');
    const signal = AbortSignal.any([this.lifetime.signal, AbortSignal.timeout(10000)]);
    try {
      await this.session.connect(token, signal);
      if (!this.lifetime.signal.aborted) this.feedback.set('');
    } catch (error) {
      if (!this.lifetime.signal.aborted) {
        this.feedback.set(error instanceof Error && error.name === 'Error' ? error.message : 'Could not sign in.');
      }
    } finally {
      if (!this.lifetime.signal.aborted) this.busy.set(false);
    }
  }
}
