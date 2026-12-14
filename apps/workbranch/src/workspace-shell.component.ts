import { afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, viewChild } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { LucideDynamicIcon, LucideGitBranch, LucideTable2 } from '@lucide/angular';
import { mountAnnotationToolbar } from '../../../packages/ui/src/annotation-toolbar';
import { AzureWorkspace } from './azure-workspace';
import { BoardStore } from './board-store';

@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, LucideDynamicIcon],
  template: `
    <div class="acc-theme workbench" data-theme="dark">
      <header class="topbar">
        <div class="brand">
          <span>Workbranch</span>
        </div>
        <span class="topbar-divider" aria-hidden="true"></span>
        <nav class="workspace-nav" aria-label="Workspace views">
          <a routerLink="/" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" ariaCurrentWhenActive="page">
            <svg [lucideIcon]="branchIcon" [size]="15" /> Canvas
          </a>
          <a routerLink="/work-items" routerLinkActive="active" ariaCurrentWhenActive="page">
            <svg [lucideIcon]="tableIcon" [size]="15" /> Work Items
          </a>
          <a routerLink="/administration" routerLinkActive="active" ariaCurrentWhenActive="page">
            Administration
          </a>
          <a routerLink="/settings/integrations" routerLinkActive="active" ariaCurrentWhenActive="page">
            Settings
          </a>
        </nav>
        <div #annotationHost class="annotation-tools"></div>
      </header>
      @if (!storageAvailable()) {
        <p class="storage-error" role="status">Browser storage is unavailable. Changes may be lost on reload.</p>
      }
      <router-outlet />
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceShellComponent {
  private readonly annotationHost = viewChild.required<ElementRef<HTMLDivElement>>('annotationHost');
  readonly azure = inject(AzureWorkspace);
  readonly storageAvailable = inject(BoardStore).storageAvailable;
  readonly branchIcon = LucideGitBranch;
  readonly tableIcon = LucideTable2;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      void this.azure.start();
      destroyRef.onDestroy(mountAnnotationToolbar(this.annotationHost().nativeElement));
    });
  }
}
