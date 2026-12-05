export interface ChartSeries {
  label: string;
  values: readonly number[];
}

export interface ChartPlotOptions {
  label: string;
  kind?: "bar" | "line" | "area";
  categories: readonly string[];
  series: readonly ChartSeries[];
}

const namespace = "http://www.w3.org/2000/svg";
const plotWidth = 600;
const plotHeight = 240;

/** Render a chart with a visible legend and the same data in a semantic table. */
export function renderChartPlot(document: Document, options: ChartPlotOptions): HTMLElement {
  const { label, categories, series, kind = "bar" } = options;
  const root = document.createElement("div");
  root.className = "acc-chart-plot";
  const svg = document.createElementNS(namespace, "svg");
  svg.setAttribute("viewBox", `0 0 ${plotWidth} ${plotHeight}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", label);

  const valueAt = (item: ChartSeries, index: number) => Number.isFinite(item.values[index]) ? item.values[index] : undefined;
  let minimum = 0;
  let maximum = 0;
  for (const item of series) {
    for (const [index] of categories.entries()) {
      const value = valueAt(item, index);
      if (value == null) continue;
      minimum = Math.min(minimum, value);
      maximum = Math.max(maximum, value);
    }
  }
  // Scale the domain before subtracting to keep large finite values finite.
  const magnitude = Math.max(Math.abs(minimum), Math.abs(maximum), 1);
  const lower = minimum / magnitude;
  const domain = maximum / magnitude - lower || 1;
  const ratio = (value: number) => (value / magnitude - lower) / domain;
  const height = plotHeight - 28;
  const y = (value: number) => 8 + (1 - ratio(value)) * height;
  const baseline = y(0);
  const categoryWidth = plotWidth / Math.max(1, categories.length);
  const x = (index: number) => categoryWidth * (index + 0.5);
  const numberFormat = { maximumFractionDigits: 4 };
  let format: Intl.NumberFormat;
  try {
    format = new Intl.NumberFormat(document.documentElement.lang || undefined, numberFormat);
  } catch {
    format = new Intl.NumberFormat(undefined, numberFormat);
  }

  const axis = document.createElementNS(namespace, "line");
  axis.setAttribute("x1", "0");
  axis.setAttribute("x2", String(plotWidth));
  axis.setAttribute("y1", String(baseline));
  axis.setAttribute("y2", String(baseline));
  axis.classList.add("acc-chart-axis");
  svg.append(axis);

  const colors = 5;
  const legend = document.createElement("ul");
  legend.className = "acc-chart-legend";
  for (const [seriesIndex, item] of series.entries()) {
    const group = document.createElementNS(namespace, "g");
    const color = "acc-chart-series-" + (seriesIndex % colors + 1);
    group.classList.add(color);
    svg.append(group);

    const legendItem = document.createElement("li");
    legendItem.className = color;
    legendItem.textContent = item.label;
    legend.append(legendItem);

    const points: Array<[number, number]> = [];
    const flushLine = () => {
      if (!points.length) return;
      if (kind === "area" && points.length > 1) {
        const fill = document.createElementNS(namespace, "polygon");
        fill.classList.add("acc-chart-area");
        const first = points[0];
        const last = points[points.length - 1];
        fill.setAttribute("points", [[first[0], baseline], ...points, [last[0], baseline]].join(" "));
        group.append(fill);
      }
      if (points.length > 1) {
        const line = document.createElementNS(namespace, "polyline");
        line.classList.add("acc-chart-line");
        line.setAttribute("points", points.join(" "));
        group.append(line);
      }
      points.length = 0;
    };

    const markers: SVGElement[] = [];
    for (const [index, category] of categories.entries()) {
      const value = valueAt(item, index);
      if (value == null) {
        flushLine();
        continue;
      }
      const label = document.createElementNS(namespace, "title");
      label.textContent = `${category} · ${item.label}: ${format.format(value)}`;
      if (kind === "bar") {
        const width = categoryWidth * 0.8 / series.length;
        const bar = document.createElementNS(namespace, "rect");
        bar.setAttribute("x", String(x(index) - categoryWidth * 0.4 + seriesIndex * width));
        bar.setAttribute("y", String(Math.min(baseline, y(value))));
        bar.setAttribute("height", String(Math.max(1, Math.abs(baseline - y(value)))));
        bar.setAttribute("width", String(width * 0.9));
        bar.append(label);
        markers.push(bar);
      } else {
        points.push([x(index), y(value)]);
        const point = document.createElementNS(namespace, "circle");
        point.setAttribute("cx", String(x(index)));
        point.setAttribute("cy", String(y(value)));
        point.setAttribute("r", "3.5");
        point.append(label);
        markers.push(point);
      }
    }
    flushLine();
    group.append(...markers);
  }

  const tickStep = Math.max(1, Math.ceil(categories.length / 6));
  for (let index = 0; index < categories.length; index += tickStep) {
    const tick = document.createElementNS(namespace, "text");
    tick.setAttribute("x", String(x(index)));
    tick.setAttribute("y", String(plotHeight - 3));
    tick.setAttribute("text-anchor", "middle");
    const category = categories[index];
    tick.textContent = category.length > 15 ? category.slice(0, 14) + "…" : category;
    svg.append(tick);
  }

  const data = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "Chart data";
  const table = document.createElement("table");
  table.className = "acc-table";
  table.createCaption().textContent = label;
  const headings = table.createTHead().insertRow();
  for (const heading of ["Category", ...series.map(item => item.label)]) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = heading;
    headings.append(cell);
  }
  const body = table.createTBody();
  for (const [index, category] of categories.entries()) {
    const row = body.insertRow();
    const cell = document.createElement("th");
    cell.scope = "row";
    cell.textContent = category;
    row.append(cell);
    for (const item of series) {
      const value = valueAt(item, index);
      row.insertCell().textContent = value == null ? "—" : format.format(value);
    }
  }
  data.append(summary, table);
  root.append(svg, legend, data);
  return root;
}
