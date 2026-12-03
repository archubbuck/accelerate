import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { AppComponent } from './app.component';
import { WorkspaceShellComponent } from './workspace-shell.component';

bootstrapApplication(WorkspaceShellComponent, {
  providers: [provideRouter([
    { path: '', pathMatch: 'full', component: AppComponent, title: 'Workbranch · Project Tree' },
    { path: 'work-items', component: AppComponent, data: { showTable: true }, title: 'Workbranch · Work items' },
    { path: '**', redirectTo: '' },
  ])],
}).catch(error => console.error(error));
