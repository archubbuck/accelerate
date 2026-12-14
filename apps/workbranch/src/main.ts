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
    { path: 'work-items', component: AppComponent, data: { showTable: true }, title: 'Workbranch · Work Items' },
    { path: 'settings/integrations', title: 'Workbranch · Integrations',
      loadComponent: () => import('./azure-integrations.component').then(module => module.AzureIntegrationsComponent) },
    { path: 'settings/work-item-types', pathMatch: 'full', redirectTo: 'administration/work-item-types' },
    {
      path: 'administration',
      loadComponent: () => import('./admin.component').then(module => module.AdminComponent),
      children: [
        {
          path: '', pathMatch: 'full', title: 'Workbranch · Roles',
          data: { accessView: 'roles', heading: 'Roles' }, loadComponent: loadAdminConsole,
        },
        {
          path: 'permissions', title: 'Workbranch · Permissions',
          data: { accessView: 'permissions', heading: 'Permissions' }, loadComponent: loadAdminConsole,
        },
        {
          path: 'users', title: 'Workbranch · Users',
          data: { accessView: 'users', heading: 'Users' }, loadComponent: loadAdminConsole,
        },
        {
          path: 'activity', title: 'Workbranch · Activity',
          loadComponent: () => import('./admin-activity.component').then(module => module.AdminActivityComponent),
        },
        { path: 'audit-history', pathMatch: 'full', redirectTo: 'activity' },
        { path: 'logs', pathMatch: 'full', redirectTo: 'activity' },
        {
          path: 'work-item-types', component: WorkItemTypesComponent, title: 'Workbranch · Work Item Types',
          canDeactivate: [(component: WorkItemTypesComponent) => component.confirmSwitch()],
        },
      ],
    },
    { path: '**', redirectTo: '' },
  ])],
}).catch(error => console.error(error));
