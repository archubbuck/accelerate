import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { registerAdminConsole } from '../../../packages/ui/src/admin-console';
import { adminDemo } from './admin-demo';

@Component({
  selector: 'app-admin',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="acc-shell-content admin-demo-notice">Read-only demo. Roles and audit history are examples. Logs also include activity from this browser.</p>
    <acc-admin-console [client]="client"></acc-admin-console>
  `,
  styles: `
    :host { display: block; flex: 1; min-block-size: 0; overflow: auto; }
    .admin-demo-notice { margin-block: 0; padding-block: var(--acc-space-3) 0; color: var(--acc-muted); }
  `,
})
export class AdminComponent {
  readonly client = adminDemo.client;

  constructor() {
    registerAdminConsole();
  }
}
