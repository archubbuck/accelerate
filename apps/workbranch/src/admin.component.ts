import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, ElementRef, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { registerAdminConsole } from '../../../packages/ui/src/admin-console';
import type { AdminConsoleClient, AdminConsoleElement, AdminSection } from '../../../packages/ui/src/admin-console';
import { adminDemo } from './admin-demo';
import { adminRecordForm, LOG_LEVELS } from './admin-records';
import type { AdminRecordKind } from './admin-records';
import { SlideOutComponent } from './slide-out.component';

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
        <a routerLink="audit-history" routerLinkActive="active" ariaCurrentWhenActive="page">Audit Records</a>
        <a routerLink="logs" routerLinkActive="active" ariaCurrentWhenActive="page">Logs</a>
        <a routerLink="work-item-types" routerLinkActive="active" ariaCurrentWhenActive="page">Work Item Types</a>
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
  imports: [SlideOutComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="acc-shell-content admin-record-heading">
      <h1>{{ heading }}</h1>
      @if (canAdd) {
        <button #addRecordTrigger class="acc-button admin-add-button" type="button"
          [attr.aria-label]="form.title" [title]="form.title" (click)="openForm()">+</button>
      }
    </header>
    @if (notice()) {
      <p class="acc-shell-content admin-record-notice" role="status">{{ notice() }}</p>
    }
    <acc-admin-console #adminConsole [attr.access-view]="accessView"
      [attr.hide-access-heading]="accessView ? '' : null"
      [attr.hide-permission-inspector]="accessView === 'permissions' ? '' : null"
      hide-audit-refresh log-search="none" [client]="client"></acc-admin-console>
    @if (adding()) {
      <app-slide-out [title]="form.title" [saveLabel]="form.title" [returnFocusTo]="addRecordTrigger()?.nativeElement" (dismissed)="adding.set(false)" (submitted)="add($event)">
        @for (field of form.fields; track field.name; let first = $first) {
          <div class="acc-field">
            <label [for]="'admin-record-' + field.name">{{ field.label }}</label>
            @switch (field.control) {
              @case ('roles') {
                <select class="acc-field-input" [id]="'admin-record-' + field.name" [name]="field.name">
                  <option value="">None</option>
                  @for (role of roleOptions(); track role.value) {
                    <option [value]="role.value">{{ role.label }}</option>
                  }
                </select>
              }
              @case ('levels') {
                <select class="acc-field-input" [id]="'admin-record-' + field.name" [name]="field.name" [required]="!!field.required">
                  @for (level of levels; track level) {
                    <option [value]="level" [selected]="level === field.initial">{{ level }}</option>
                  }
                </select>
              }
              @case ('textarea') {
                <textarea class="acc-field-input" [id]="'admin-record-' + field.name" [name]="field.name"
                  [required]="!!field.required" [maxLength]="field.maxLength ?? 120" rows="4"></textarea>
              }
              @default {
                <input class="acc-field-input" [id]="'admin-record-' + field.name" [name]="field.name"
                  [required]="!!field.required" [maxLength]="field.maxLength ?? 120" [value]="field.initial ?? ''"
                  [attr.autofocus]="first ? '' : null">
              }
            }
          </div>
        }
        @if (error()) { <p class="acc-field-error" role="alert">{{ error() }}</p> }
      </app-slide-out>
    }
  `,
  styles: `
    :host { display: block; }
  `,
})
export class AdminConsoleComponent {
  private readonly routeData = inject(ActivatedRoute).snapshot.data;
  private readonly section: AdminSection = this.routeData['section'];
  readonly heading: string = this.routeData['heading'] ?? 'Administration';
  readonly canAdd = this.section === 'access';
  readonly accessView: 'roles' | 'permissions' | 'users' | null = this.routeData['accessView'] ?? null;
  readonly client: AdminConsoleClient = { [this.section]: adminDemo.client[this.section] };
  readonly recordKind: AdminRecordKind = this.section === 'access' ? this.accessView ?? 'roles' : this.section;
  readonly form = adminRecordForm(this.recordKind);
  readonly levels = LOG_LEVELS;
  readonly adding = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly roleOptions = signal<ReturnType<typeof adminDemo.roleOptions>>([]);
  protected readonly addRecordTrigger = viewChild<ElementRef<HTMLButtonElement>>('addRecordTrigger');
  private readonly adminConsole = viewChild.required<ElementRef<AdminConsoleElement>>('adminConsole');

  constructor() {
    registerAdminConsole();
  }

  openForm(): void {
    this.error.set('');
    this.notice.set('');
    this.roleOptions.set(adminDemo.roleOptions());
    this.adding.set(true);
  }

  add(form: FormData): void {
    const values = Object.fromEntries(this.form.fields.map(field => [field.name, String(form.get(field.name) ?? '')]));
    const result = adminDemo.addRecord(this.recordKind, values);
    if (result.error) {
      this.error.set(result.error);
      return;
    }
    this.adding.set(false);
    this.notice.set(result.notice ?? 'Record added.');
    void this.adminConsole().nativeElement.refresh();
  }
}
