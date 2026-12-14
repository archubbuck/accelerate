import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AzureWorkspace } from './azure-workspace';

@Component({
  selector: 'app-azure-integrations',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="azure-settings">
      <h1>Integrations</h1>
      <section aria-labelledby="azure-heading">
        <h2 id="azure-heading">Azure Boards</h2>
        @if (azure.configured() === null || azure.connectionLoading()) {
          <p role="status">Checking connection…</p>
        } @else if (!azure.configured()) {
          <p>Azure Boards is unavailable on this deployment.</p>
        } @else if (!azure.signedIn()) {
          <p>Sign in to connect your Azure Boards project.</p>
          <button class="acc-button" type="button" (click)="azure.signIn()">Sign in</button>
          @if (azure.signInError()) { <p role="alert">{{ azure.signInError() }}</p> }
        } @else {
          @let connection = azure.connection();
          @if (connection) {
            <p role="status">Connected to <strong>{{ connection.organization }} / {{ connection.project }}</strong> · {{ connection.writeEnabled ? 'Field editing enabled' : 'Read only' }}</p>
            <div class="azure-actions">
              <a class="plain-button" routerLink="/" (click)="azure.select(true)">Open Azure canvas</a>
              <button class="plain-button" type="button" [disabled]="azure.saving()" (click)="azure.disconnect()">Disconnect</button>
            </div>
          }
          <form (submit)="connect($event, organization, project, pat, writeEnabled.checked)">
            <label>Organization
              <input #organization class="acc-field-input" name="organization" required maxlength="50"
                [value]="connection?.organization ?? ''" placeholder="Your organization name" autocomplete="off" />
            </label>
            <label>Project
              <input #project class="acc-field-input" name="project" required maxlength="64"
                [value]="connection?.project ?? ''" placeholder="Your project name" autocomplete="off" />
            </label>
            <label>Personal access token
              <input #pat class="acc-field-input" name="pat" type="password" autocomplete="new-password"
                spellcheck="false" required maxlength="128" aria-describedby="azure-pat-help" />
            </label>
            <label class="azure-edit-setting">
              <input #writeEnabled type="checkbox" [checked]="connection?.writeEnabled ?? false" />
              Enable field editing
            </label>
            <p id="azure-pat-help">Use a token for this organization with Work Items (Read &amp; write) for editing or Work Items (Read) for read-only access.</p>
            <div class="azure-actions">
              <button class="acc-button" type="submit" [disabled]="azure.saving()">
                {{ azure.saving() ? 'Working…' : connection ? 'Test and replace connection' : 'Test and connect' }}
              </button>
              <button class="plain-button" type="button" (click)="azure.signOut()" [disabled]="azure.saving()">Sign out</button>
            </div>
          </form>
        }
        @if (azure.connectionError()) {
          <p role="alert">{{ azure.connectionError() }}</p>
          <button class="plain-button" type="button" [disabled]="azure.saving()" (click)="azure.loadConnection()">Reload connection</button>
        }
      </section>
    </main>
  `,
})
export class AzureIntegrationsComponent {
  readonly azure = inject(AzureWorkspace);

  connect(event: Event, organization: HTMLInputElement, project: HTMLInputElement, pat: HTMLInputElement, writeEnabled: boolean): void {
    event.preventDefault();
    const token = pat.value;
    pat.value = '';
    void this.azure.save(organization.value, project.value, token, writeEnabled);
  }
}
