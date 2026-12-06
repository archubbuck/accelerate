"use client";

import { createDataTable, type DataTableCell } from "@acceleratorsdk/ui/data-table";
import { useEffect, useMemo, useRef } from "react";

export interface ManagedDataTableProps {
  caption: string;
  columns: readonly string[];
  rows: readonly (readonly DataTableCell[])[];
  hideCaption?: boolean;
  className?: string;
}

/** The shared table with sorting, filtering, grouping, coloring and column visibility. */
export function ManagedDataTable({ caption, columns, rows, hideCaption = false, className }: ManagedDataTableProps) {
  const host = useRef<HTMLDivElement>(null);
  const render = useMemo(() => createDataTable({ hideCaption }), [hideCaption]);
  useEffect(() => {
    host.current?.replaceChildren(render(caption, [...columns], rows));
  }, [caption, columns, rows, render]);
  return <div ref={host} className={className} />;
}
