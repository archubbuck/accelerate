import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { LucideDynamicIcon, LucideGitBranch, LucideTable2 } from '@lucide/angular';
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
          <a routerLink="/" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" ariaCurrentWhenActive="page">
            <svg [lucideIcon]="branchIcon" [size]="15" /> Canvas
          </a>
          <a routerLink="/work-items" routerLinkActive="active" ariaCurrentWhenActive="page">
            <svg [lucideIcon]="tableIcon" [size]="15" /> Work items
          </a>
        </nav>
        <span class="local-status" [class.storage-off]="!storageAvailable()" role="status">
          <span class="local-status-dot"></span><span class="local-status-label">{{ storageAvailable() ? 'Local workspace' : 'Storage unavailable' }}</span>
        </span>
      </header>
      <router-outlet />
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceShellComponent {
  readonly storageAvailable = inject(BoardStore).storageAvailable;
  readonly branchIcon = LucideGitBranch;
  readonly tableIcon = LucideTable2;
}
