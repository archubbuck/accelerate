import { provideLogging } from '@accelerate/angular/logging';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { AppComponent } from './app.component';
import { WorkItemTypesComponent } from './work-item-types.component';
import { WorkspaceShellComponent } from './workspace-shell.component';

bootstrapApplication(WorkspaceShellComponent, {
  providers: [provideLogging({ service: 'workbranch' }), provideRouter([
    { path: '', pathMatch: 'full', component: AppComponent, title: 'Workbranch · Project Tree' },
    { path: 'work-items', component: AppComponent, data: { showTable: true }, title: 'Workbranch · Work items' },
    {
      path: 'settings/work-item-types', component: WorkItemTypesComponent, title: 'Workbranch · Work item types',
      canDeactivate: [(component: WorkItemTypesComponent) => component.confirmSwitch()],
    },
    { path: '**', redirectTo: '' },
  ])],
}).catch(error => console.error(error));
