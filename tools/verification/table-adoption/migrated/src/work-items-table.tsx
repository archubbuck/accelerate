import { ServerDataTable as SharedTable } from "@acceleratorsdk/react/components";
import { useMemo } from "react";
import { workItems, type View } from "./work-items.js";

export function WorkItemsTable({ view }: { view: View }) {
  const options = useMemo(() => workItems(view), [view]);
  return <SharedTable options={options} />;
}
