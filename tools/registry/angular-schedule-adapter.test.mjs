import assert from "node:assert/strict";
import { test } from "node:test";
import { createScheduleData } from "./fixtures/angular-schedule/schedule-data.ts";

test("schedule adapter translates pagination and rows and forwards cancellation", async () => {
  const signal = new AbortController().signal;
  const adapter = createScheduleData({
    async list(request, requestSignal) {
      assert.deepEqual(request, { pageNumber: 3, pageSize: 25 });
      assert.equal(requestSignal, signal);
      return { entries: [{ scheduleId: "schedule-1", label: "Schedule 1" }], totalCount: 51 };
    },
  });

  assert.deepEqual(await adapter.load({ page: 2, pageSize: 25 }, signal), {
    rows: [{ id: "schedule-1", title: "Schedule 1" }],
    total: 51,
  });
});

test("schedule adapter leaves error handling to the Accelerate table controller", async () => {
  const error = new Error("Schedule service unavailable");
  const adapter = createScheduleData({ async list() { throw error; } });
  await assert.rejects(adapter.load({ page: 0, pageSize: 25 }, new AbortController().signal), error);
});
