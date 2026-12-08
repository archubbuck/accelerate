import { afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject } from "@angular/core";
import { mountAnnotationToolbar } from "@acceleratorsdk/ui/annotation-toolbar";

/** Floating annotation controls. Mount inside an acc-theme root. */
@Component({
  selector: "acc-annotation-toolbar",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: "",
})
export class AccAnnotationToolbar {
  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef);
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      destroy.onDestroy(mountAnnotationToolbar(host.nativeElement));
    });
  }
}
