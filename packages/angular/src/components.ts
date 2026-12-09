import { ChangeDetectionStrategy, Component, Directive, computed, inject, input } from "@angular/core";
import { componentCatalog, formFieldAccessibility, type ButtonSize, type ButtonType, type ButtonVariant } from "@acceleratorsdk/ui/components";

@Directive({
  selector: "button[accButton]",
  standalone: true,
  host: {
    "[class]": "componentClass",
    "[attr.type]": "buttonType()",
    "[attr.data-variant]": "variant()",
    "[attr.data-size]": "size()",
  },
})
export class AccButton {
  protected readonly componentClass = componentCatalog.button.className;
  readonly buttonType = input<ButtonType>(componentCatalog.button.defaultType, { alias: "type" });
  readonly variant = input<ButtonVariant>(componentCatalog.button.defaultVariant);
  readonly size = input<ButtonSize>();
}

@Component({
  selector: "dl[accMetricCard]",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { "[class]": "componentClass" },
  template: `
    <dt>{{ label() }}</dt>
    <dd>
      <div class="acc-metric-value">{{ value() }}</div>
      @if (description() != null) {
        <div class="acc-description">{{ description() }}</div>
      }
    </dd>
  `,
})
export class AccMetricCard {
  protected readonly componentClass = componentCatalog.metricCard.className;
  readonly label = input.required<string>();
  readonly value = input.required<string | number>();
  readonly description = input<string>();
}

@Component({
  selector: "acc-form-field",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { "[class]": "componentClass" },
  template: `
    <label [attr.for]="controlId()">{{ label() }}</label>
    @if (accessibility().descriptionId; as descriptionId) {
      <div class="acc-description" [id]="descriptionId">{{ description() }}</div>
    }
    <ng-content select="[accFieldControl]" />
    @if (accessibility().errorId; as errorId) {
      <div class="acc-field-error" [id]="errorId">{{ error() }}</div>
    }
  `,
})
export class AccFormField {
  protected readonly componentClass = componentCatalog.formField.className;
  readonly controlId = input.required<string>();
  readonly label = input.required<string>();
  readonly description = input<string>();
  readonly error = input<string>();
  readonly describedBy = input<string>();
  readonly accessibility = computed(() => formFieldAccessibility(this.controlId(), {
    hasDescription: this.description() != null,
    hasError: Boolean(this.error()),
    describedBy: this.describedBy(),
  }));
}

@Directive({
  selector: "input[accFieldControl], select[accFieldControl], textarea[accFieldControl]",
  standalone: true,
  host: {
    "[class]": "componentClass",
    "[id]": "field.controlId()",
    "[attr.aria-describedby]": "field.accessibility().describedBy",
    "[attr.aria-invalid]": "field.accessibility().invalid",
  },
})
export class AccFieldControl {
  protected readonly componentClass = componentCatalog.formField.controlClassName;
  protected readonly field = inject(AccFormField);
}

export * from "./catalog.js";
export { AccDataTable, AccServerDataTable } from "./managed-data-table.js";
export { AccChartPlot } from "./chart-plot.js";

export { AccAnnotationToolbar } from "./annotation-toolbar.js";
