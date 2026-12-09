import { ACCELERATE_LOGGER } from '@accelerate/angular/logging';
import { createConsoleTransport, createLogger } from '@accelerate/observability/logging';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { adminDemo } from './admin-demo';
import { AppComponent } from './app.component';
import { WorkItemTypesComponent } from './work-item-types.component';
import { WorkspaceShellComponent } from './workspace-shell.component';

const loadAdminConsole = () => import('./admin.component').then(module => module.AdminConsoleComponent);

bootstrapApplication(WorkspaceShellComponent, {
  providers: [{
    provide: ACCELERATE_LOGGER,
    useFactory: () => createLogger({
      service: 'workbranch',
      transports: [createConsoleTransport(), adminDemo.transport],
    }),
  }, provideRouter([
    { path: '', pathMatch: 'full', component: AppComponent, title: 'Workbranch · Canvas' },
    { path: 'work-items', component: AppComponent, data: { showTable: true }, title: 'Workbranch · Work items' },
    { path: 'settings/work-item-types', pathMatch: 'full', redirectTo: 'administration/work-item-types' },
    {
      path: 'administration',
      loadComponent: () => import('./admin.component').then(module => module.AdminComponent),
      children: [
        {
          path: '', pathMatch: 'full', title: 'Workbranch · Roles',
          data: { section: 'access', accessView: 'roles', heading: 'Roles' }, loadComponent: loadAdminConsole,
        },
        {
          path: 'permissions', title: 'Workbranch · Permissions',
          data: { section: 'access', accessView: 'permissions', heading: 'Permissions' }, loadComponent: loadAdminConsole,
        },
        {
          path: 'users', title: 'Workbranch · Users',
          data: { section: 'access', accessView: 'users', heading: 'Users' }, loadComponent: loadAdminConsole,
        },
        {
          path: 'audit-history', title: 'Workbranch · Audit Records',
          data: { section: 'audit', heading: 'Audit Records' }, loadComponent: loadAdminConsole,
        },
        {
          path: 'logs', title: 'Workbranch · Logs',
          data: { section: 'logs', heading: 'Logs' }, loadComponent: loadAdminConsole,
        },
        {
          path: 'work-item-types', component: WorkItemTypesComponent, title: 'Workbranch · Work Item Types',
          canDeactivate: [(component: WorkItemTypesComponent) => component.confirmSwitch()],
        },
      ],
    },
    { path: '**', redirectTo: '' },
  ])],
}).catch(error => console.error(error));
