import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, inject } from '@angular/core';
import { ActivatedRoute, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { registerAdminConsole } from '../../../packages/ui/src/admin-console';
import type { AdminConsoleClient, AdminSection } from '../../../packages/ui/src/admin-console';
import { adminDemo } from './admin-demo';

@Component({
  selector: 'app-admin',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="acc-shell-content admin-sections">
      <nav class="workspace-nav" aria-label="Administration sections">
        <a routerLink="/administration" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }"
          ariaCurrentWhenActive="page">Console</a>
        <a routerLink="audit-history" routerLinkActive="active" ariaCurrentWhenActive="page">Audit history</a>
        <a routerLink="logs" routerLinkActive="active" ariaCurrentWhenActive="page">Logs</a>
        <a routerLink="work-item-types" routerLinkActive="active" ariaCurrentWhenActive="page">Work item types</a>
      </nav>
    </div>
    <router-outlet />
  `,
  styles: `
    :host { display: block; flex: 1; min-block-size: 0; overflow: auto; }
    .admin-sections { padding-block: var(--acc-space-3) 0; }
    .workspace-nav { flex-wrap: wrap; }
  `,
})
export class AdminComponent {}

@Component({
  selector: 'app-admin-console',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="acc-shell-content admin-demo-notice">Read-only demo. Roles and audit history are examples. Logs also include activity from this browser.</p>
    <acc-admin-console [client]="client"></acc-admin-console>
  `,
  styles: `
    :host { display: block; }
    .admin-demo-notice { margin-block: 0; padding-block: var(--acc-space-3) 0; color: var(--acc-muted); }
  `,
})
export class AdminConsoleComponent {
  private readonly section: AdminSection = inject(ActivatedRoute).snapshot.data['section'];
  readonly client: AdminConsoleClient = { [this.section]: adminDemo.client[this.section] };

  constructor() {
    registerAdminConsole();
  }
}
