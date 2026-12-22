import { ChangeDetectionStrategy, Component, ElementRef, input, output, viewChild } from '@angular/core';
import { LucideDynamicIcon, LucideX } from '@lucide/angular';

@Component({
  selector: 'app-slide-out',
  imports: [LucideDynamicIcon],
  template: `
    <dialog #dialog class="editor" aria-labelledby="slide-out-title" (cancel)="cancel($event)">
      <form class="editor-form" [attr.novalidate]="validate() ? null : ''" (submit)="submit($event)">
        <header class="editor-heading">
          <h2 id="slide-out-title">{{ title() }}</h2>
          <button type="button" class="icon-button" aria-label="Close panel" (click)="dismissed.emit()">
            <svg [lucideIcon]="closeIcon" [size]="20" />
          </button>
        </header>
        <div class="editor-body">
          <ng-content />
        </div>
        <footer class="editor-footer">
          <button type="button" class="acc-button" data-variant="secondary" (click)="dismissed.emit()">Cancel</button>
          <button type="submit" class="acc-button" [disabled]="saveDisabled()">{{ saveLabel() }}</button>
        </footer>
      </form>
    </dialog>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SlideOutComponent {
  readonly title = input.required<string>();
  readonly saveLabel = input('Add record');
  readonly saveDisabled = input(false);
  readonly validate = input(true);
  readonly returnFocusTo = input<HTMLElement>();
  readonly dismissed = output<void>();
  readonly submitted = output<FormData>();
  readonly closeIcon = LucideX;
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  ngAfterViewInit(): void {
    this.dialog().nativeElement.showModal();
  }

  ngOnDestroy(): void {
    this.dialog().nativeElement.close();
    const trigger = this.returnFocusTo();
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
  }

  cancel(event: Event): void {
    event.preventDefault();
    this.dismissed.emit();
  }

  submit(event: SubmitEvent): void {
    event.preventDefault();
    this.submitted.emit(new FormData(event.currentTarget as HTMLFormElement));
  }
}
