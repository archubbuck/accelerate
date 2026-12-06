import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, effect, inject, input, signal } from "@angular/core";
import { renderChartPlot, type ChartPlotOptions } from "@acceleratorsdk/ui/components";

@Component({
  selector: "acc-chart-plot",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: "",
})
export class AccChartPlot {
  readonly options = input.required<ChartPlotOptions>();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly ready = signal(false);

  constructor() {
    afterNextRender(() => this.ready.set(true));
    effect(() => {
      if (this.ready()) {
        const element = this.host.nativeElement;
        element.replaceChildren(renderChartPlot(element.ownerDocument, this.options()));
      }
    });
  }
}
