import { TestBed } from "@angular/core/testing";
import { expect, it, vi } from "vitest";
import { SchedulePage, SCHEDULE_CLIENT } from "./schedule-page";

it("keeps native controls and uses the existing schedule client for pagination and retry", async () => {
  const list = vi.fn()
    .mockResolvedValueOnce({ entries: [{ scheduleId: "a", label: "Morning" }], totalCount: 26 })
    .mockRejectedValueOnce(new Error("Schedule service unavailable"))
    .mockResolvedValueOnce({ entries: [{ scheduleId: "b", label: "Evening" }], totalCount: 26 });
  TestBed.configureTestingModule({
    imports: [SchedulePage],
    providers: [{ provide: SCHEDULE_CLIENT, useValue: { list } }],
  });
  const fixture = TestBed.createComponent(SchedulePage);
  const page: HTMLElement = fixture.nativeElement;
  fixture.detectChanges();

  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(page.querySelector("td")?.textContent).toContain("Morning");
  });
  expect(page.querySelector("section")?.classList.contains("acc-card")).toBe(true);
  const [previous, next] = page.querySelectorAll("button");
  expect(previous.disabled).toBe(true);
  expect(next.classList.contains("acc-button")).toBe(true);
  expect(next.type).toBe("button");
  next.click();

  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain("Could not load schedules");
  });
  page.querySelector("button")?.click();

  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(page.querySelector("td")?.textContent).toContain("Evening");
  });
  expect(list.mock.calls.map(([request]) => request.pageNumber)).toEqual([1, 2, 2]);
  expect(page.querySelectorAll("button")[1].disabled).toBe(true);
});
