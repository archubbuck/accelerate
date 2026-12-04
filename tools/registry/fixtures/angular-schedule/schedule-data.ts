import type { TableDataProvider } from "@accelerate/ui/tables";

export interface ScheduleRow {
  readonly id: string;
  readonly title: string;
}

export interface LegacyScheduleClient {
  list(
    request: { readonly pageNumber: number; readonly pageSize: number },
    signal: AbortSignal,
  ): Promise<{
    readonly entries: readonly { readonly scheduleId: string; readonly label: string }[];
    readonly totalCount: number;
  }>;
}

export function createScheduleData(client: LegacyScheduleClient): TableDataProvider<ScheduleRow> {
  return {
    async load(query, signal) {
      const result = await client.list({ pageNumber: query.page + 1, pageSize: query.pageSize }, signal);
      return {
        rows: result.entries.map(entry => ({ id: entry.scheduleId, title: entry.label })),
        total: result.totalCount,
      };
    },
  };
}
