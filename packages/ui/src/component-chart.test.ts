// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { renderChartPlot } from "./components.js";

describe("shared chart renderer", () => {
  it("renders signed bar values and exposes the same data in a table", () => {
    const chart = renderChartPlot(document, {
      label: "Change by month",
      categories: ["April", "May"],
      series: [{ label: "Revenue", values: [-20, 35] }, { label: "Costs", values: [-10, 12] }],
    });
    expect(chart.querySelector("svg")?.getAttribute("aria-label")).toBe("Change by month");
    expect(chart.querySelectorAll("rect")).toHaveLength(4);
    expect(chart.querySelectorAll("tbody tr")[0].textContent).toContain("-20");
  });

  it("breaks lines across gaps and ignores nonfinite data", () => {
    const chart = renderChartPlot(document, {
      label: "Temperature",
      kind: "line",
      categories: ["A", "B", "C", "D", "E"],
      series: [{ label: "Office", values: [10, 15, NaN, 12, 8] }],
    });
    expect(chart.querySelectorAll("polyline")).toHaveLength(2);
    expect(chart.querySelectorAll("circle")).toHaveLength(4);
    expect(chart.querySelectorAll("tbody tr")[2].textContent).toBe("C—");
  });
});
