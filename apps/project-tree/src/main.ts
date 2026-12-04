import { ACCELERATE_LOGGER } from '@accelerate/angular/logging';
import { createConsoleTransport, createLogger } from '@accelerate/observability/logging';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { adminDemo } from './admin-demo';
import { AppComponent } from './app.component';
import { WorkItemTypesComponent } from './work-item-types.component';
import { WorkspaceShellComponent } from './workspace-shell.component';

bootstrapApplication(WorkspaceShellComponent, {
  providers: [{
    provide: ACCELERATE_LOGGER,
    useFactory: () => createLogger({
      service: 'workbranch',
      transports: [createConsoleTransport(), adminDemo.transport],
    }),
  }, provideRouter([
    { path: '', pathMatch: 'full', component: AppComponent, title: 'Workbranch · Project Tree' },
    { path: 'work-items', component: AppComponent, data: { showTable: true }, title: 'Workbranch · Work items' },
    {
      path: 'settings/work-item-types', component: WorkItemTypesComponent, title: 'Workbranch · Work item types',
      canDeactivate: [(component: WorkItemTypesComponent) => component.confirmSwitch()],
    },
    {
      path: 'administration', title: 'Workbranch · Administration',
      loadComponent: () => import('./admin.component').then(module => module.AdminComponent),
    },
    { path: '**', redirectTo: '' },
  ])],
}).catch(error => console.error(error));
