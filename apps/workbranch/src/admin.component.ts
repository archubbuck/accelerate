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
          ariaCurrentWhenActive="page">Roles</a>
        <a routerLink="permissions" routerLinkActive="active" ariaCurrentWhenActive="page">Permissions</a>
        <a routerLink="users" routerLinkActive="active" ariaCurrentWhenActive="page">Users</a>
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
    <acc-admin-console [attr.access-view]="accessView" [client]="client"></acc-admin-console>
  `,
  styles: `
    :host { display: block; }
  `,
})
export class AdminConsoleComponent {
  private readonly routeData = inject(ActivatedRoute).snapshot.data;
  private readonly section: AdminSection = this.routeData['section'];
  readonly accessView: 'roles' | 'permissions' | 'users' | null = this.routeData['accessView'] ?? null;
  readonly client: AdminConsoleClient = { [this.section]: adminDemo.client[this.section] };

  constructor() {
    registerAdminConsole();
  }
}
