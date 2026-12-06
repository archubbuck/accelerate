"use client";

import { renderChartPlot, type ChartPlotOptions } from "@acceleratorsdk/ui/components";
import { useEffect, useRef } from "react";

export function ChartPlot({ options }: { options: ChartPlotOptions }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = host.current;
    if (element) element.replaceChildren(renderChartPlot(element.ownerDocument, options));
  }, [options]);
  return <div ref={host} />;
}
