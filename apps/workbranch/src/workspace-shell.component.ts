import { afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, viewChild } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { LucideDynamicIcon, LucideGitBranch, LucideSlidersHorizontal, LucideTable2 } from '@lucide/angular';
import { mountAnnotationToolbar } from '../../../packages/ui/src/annotation-toolbar';
import { BoardStore } from './board-store';

@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, LucideDynamicIcon],
  template: `
    <div class="acc-theme workbench" data-theme="dark">
      <header class="topbar">
        <div class="brand">
          <span class="brand-icon"><svg [lucideIcon]="branchIcon" [size]="20" /></span>
          <span>Workbranch</span>
        </div>
        <span class="topbar-divider" aria-hidden="true"></span>
        <nav class="workspace-nav" aria-label="Workspace views">
          <a routerLink="/" routerLinkActive="active" [routerLinkActiveOptions]="canvasLinkOptions" ariaCurrentWhenActive="page">
            <svg [lucideIcon]="branchIcon" [size]="15" /> Canvas
          </a>
          <a routerLink="/work-items" routerLinkActive="active" ariaCurrentWhenActive="page">
            <svg [lucideIcon]="tableIcon" [size]="15" /> Work items
          </a>
          <a routerLink="/settings/work-item-types" routerLinkActive="active" ariaCurrentWhenActive="page">
            <svg [lucideIcon]="settingsIcon" [size]="15" /> Types
          </a>
          <a routerLink="/administration" routerLinkActive="active" ariaCurrentWhenActive="page">
            Administration
          </a>
        </nav>
        <button class="local-status" type="button" popovertarget="workspace-info" [class.storage-off]="!storageAvailable()"
          [attr.aria-label]="storageAvailable() ? 'Local workspace' : 'Storage unavailable'">
          <span class="local-status-dot" aria-hidden="true"></span>
          <span role="status">{{ storageAvailable() ? 'Local workspace' : 'Storage unavailable' }}</span>
        </button>
        <div id="workspace-info" class="workspace-info" popover>
          <h2>Local workspace</h2>
          <p>This demo starts with the Website launch sample board.</p>
          @if (storageAvailable()) {
            <p>Work items, types, and table settings are saved in this browser. Item links open items that exist in the browser where the link is opened.</p>
          } @else {
            <p>Browser storage is unavailable. Changes may be lost when you reload or close the page.</p>
          }
        </div>
      </header>
      <router-outlet />
      <div #annotationHost class="annotation-dock"></div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceShellComponent {
  private readonly annotationHost = viewChild.required<ElementRef<HTMLDivElement>>('annotationHost');
  readonly storageAvailable = inject(BoardStore).storageAvailable;
  readonly branchIcon = LucideGitBranch;
  readonly settingsIcon = LucideSlidersHorizontal;
  readonly tableIcon = LucideTable2;
  readonly canvasLinkOptions = { paths: 'exact', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' } as const;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      destroyRef.onDestroy(mountAnnotationToolbar(this.annotationHost().nativeElement));
    });
  }
}
