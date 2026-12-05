/** Shared defaults and native control semantics for the styled components. */
export const componentCatalog = {
  button: {
    className: "acc-button",
    variants: ["primary", "secondary", "outline", "ghost", "destructive", "link"],
    sizes: ["sm", "lg", "icon"],
    defaultVariant: "primary",
    defaultType: "button",
  },
  metricCard: { className: "acc-card acc-metric" },
  formField: { className: "acc-field", controlClassName: "acc-field-input" },
} as const;

export type ButtonVariant = (typeof componentCatalog.button.variants)[number];
export type ButtonSize = (typeof componentCatalog.button.sizes)[number];
export type ButtonType = "button" | "reset" | "submit";

export function formFieldAccessibility(
  id: string,
  options: { hasDescription: boolean; hasError: boolean; describedBy?: string },
) {
  const descriptionId = options.hasDescription ? id + "-description" : undefined;
  const errorId = options.hasError ? id + "-error" : undefined;

  return {
    descriptionId,
    errorId,
    describedBy: [options.describedBy, descriptionId, errorId].filter(Boolean).join(" ") || undefined,
    invalid: options.hasError ? true : undefined,
  };
}

export { componentParts, type ComponentPart } from "./component-parts.js";
export { attachComponentBehavior, type ComponentBehavior, type ComponentValueEvent } from "./component-behaviors.js";
export { renderChartPlot, type ChartPlotOptions, type ChartSeries } from "./component-chart.js";
