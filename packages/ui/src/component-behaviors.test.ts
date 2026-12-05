// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { attachComponentBehavior, type ComponentBehavior } from "./components.js";

const cleanups: (() => void)[] = [];

function render(name: ComponentBehavior, markup: string) {
  const host = document.createElement("div");
  host.innerHTML = markup;
  const root = host.firstElementChild as HTMLElement;
  document.body.append(root);
  cleanups.push(() => root.remove(), attachComponentBehavior(name, root));
  return root;
}

afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  vi.useRealTimers();
});

function key(target: Element, key: string) {
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
}

describe("shared catalog interactions", () => {
  it("links tabs with panels and skips disabled tabs with the keyboard", () => {
    const root = render("tabs", `
      <div class="acc-tabs">
        <div role="tablist">
          <button role="tab" aria-controls="first" id="tab-first">First</button>
          <button role="tab" aria-controls="second" disabled>Second</button>
          <button role="tab" aria-controls="third" id="tab-third">Third</button>
        </div>
        <div role="tabpanel" id="first" aria-labelledby="tab-first"></div>
        <div role="tabpanel" id="third" aria-labelledby="tab-third"></div>
      </div>`);
    const first = root.querySelector<HTMLButtonElement>("#tab-first")!;
    const third = root.querySelector<HTMLButtonElement>("#tab-third")!;
    expect(first.tabIndex).toBe(0);
    expect(root.querySelector("#third")?.hasAttribute("hidden")).toBe(true);
    key(first, "ArrowRight");
    expect(document.activeElement).toBe(third);
    expect(third.getAttribute("aria-selected")).toBe("true");
    expect(root.querySelector("#first")?.hasAttribute("hidden")).toBe(true);
    key(third, "Home");
    expect(document.activeElement).toBe(first);
    expect(root.querySelector("#first")?.hasAttribute("hidden")).toBe(false);
  });

  it("filters combobox options and emits the selected value", () => {
    const root = render("combobox", `
      <div class="acc-combobox">
        <input data-acc-search aria-label="Fruit">
        <div id="fruit-options" data-acc-options>
          <button data-acc-option value="apple">Apple</button>
          <button data-acc-option value="pear">Pear</button>
        </div>
      </div>`);
    const changed = vi.fn();
    root.addEventListener("acc-change", changed);
    const input = root.querySelector("input")!;
    input.value = "pea";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.querySelector('[value="apple"]')?.hasAttribute("hidden")).toBe(true);
    key(input, "ArrowDown");
    expect(input.getAttribute("aria-activedescendant")).toBe("fruit-options-option-1");
    key(input, "Enter");
    expect(input.value).toBe("Pear");
    expect(input.getAttribute("aria-expanded")).toBe("false");
    expect(changed.mock.calls[0][0].detail).toEqual({ value: "pear" });
  });

  it("supports keyboard selection and enforces calendar bounds across months", () => {
    const root = render("calendar", '<div data-min="2024-02-28" data-max="2024-03-02" data-value="2024-02-29"></div>');
    const selected = vi.fn();
    root.addEventListener("acc-change", selected);
    const leapDay = root.querySelector<HTMLButtonElement>('[data-day="2024-02-29"]')!;
    expect(leapDay.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector<HTMLButtonElement>('[aria-label="Previous month"]')!.disabled).toBe(true);
    key(leapDay, "ArrowRight");
    const march1 = root.querySelector<HTMLButtonElement>('[data-day="2024-03-01"]')!;
    expect(document.activeElement).toBe(march1);
    march1.click();
    expect(selected.mock.calls[0][0].detail.value).toBe("2024-03-01");
    expect(root.querySelector<HTMLButtonElement>('[data-day="2024-03-03"]')!.disabled).toBe(true);
  });

  it("validates steps and preserves earlier questionnaire answers in a submitted form", () => {
    const root = render("questionnaire", `
      <form class="acc-questionnaire">
        <fieldset class="acc-questionnaire-step"><legend>Profile</legend><input name="first" required></fieldset>
        <fieldset class="acc-questionnaire-step"><legend>Contact</legend><input name="second"></fieldset>
        <button type="button" data-acc-step="next">Continue</button>
        <button type="submit" data-acc-step="submit">Submit</button>
      </form>`) as HTMLFormElement;
    const next = root.querySelector<HTMLButtonElement>('[data-acc-step="next"]')!;
    const second = root.querySelectorAll("fieldset")[1];
    next.click();
    expect(second.hidden).toBe(true);
    root.querySelector("input")!.value = "Adam";
    next.click();
    expect(second.hidden).toBe(false);
    expect(new FormData(root).get("first")).toBe("Adam");
  });

  it("enforces panel bounds and disposes its keyboard listener", () => {
    const root = render("resizable", '<div data-min="20" data-max="70"><div></div><button data-acc-handle></button><div></div></div>');
    const handle = root.querySelector("button")!;
    key(handle, "End");
    expect(handle.getAttribute("aria-valuenow")).toBe("70");
    key(handle, "ArrowRight");
    expect(handle.getAttribute("aria-valuenow")).toBe("70");
    const dispose = cleanups.pop()!;
    dispose();
    key(handle, "Home");
    expect(handle.getAttribute("aria-valuenow")).toBe("70");
  });

  it("pauses timed toast dismissal while an action has focus", () => {
    vi.useFakeTimers();
    const root = render("toast", '<div class="acc-toast" data-duration="100"><button data-acc-dismiss>Dismiss</button></div>');
    const dismissed = vi.fn();
    root.addEventListener("acc-dismiss", dismissed);
    root.querySelector("button")!.focus();
    vi.advanceTimersByTime(250);
    expect(root.hidden).toBe(false);
    root.querySelector("button")!.blur();
    vi.advanceTimersByTime(100);
    expect(root.hidden).toBe(true);
    expect(dismissed).toHaveBeenCalledOnce();
  });

  it("retains native OTP input behavior and strips non-digits only in numeric mode", () => {
    const input = render("otp", '<input inputmode="numeric" autocomplete="one-time-code">') as HTMLInputElement;
    input.value = "12 34-a5";
    input.dispatchEvent(new InputEvent("input", { bubbles: true }));
    expect(input.value).toBe("12345");
    input.inputMode = "text";
    input.value = "a123";
    input.dispatchEvent(new InputEvent("input", { bubbles: true }));
    expect(input.value).toBe("a123");
  });
});
