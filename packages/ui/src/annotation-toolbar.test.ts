// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountAnnotationToolbar, type PageAnnotation } from "./annotation-toolbar.js";

let dispose: () => void;
let host: HTMLElement;
let writeText: ReturnType<typeof vi.fn>;

function button(label: string) {
  return Array.from(host.querySelectorAll("button")).find(control => control.textContent === label)!;
}

function addComment(text: string) {
  host.querySelector("textarea")!.value = text;
  button("Add comment").click();
}

function key(node: Element, value: string) {
  node.dispatchEvent(new KeyboardEvent("keydown", { key: value, bubbles: true, cancelable: true }));
}

beforeEach(() => {
  document.body.innerHTML = '<main><button data-annotation-id="primary:🚀" data-annotation-label="Save">Save</button><button id="cancel">Cancel</button></main><div id="host"></div>';
  history.replaceState(null, "", "/review?token=private");
  host = document.getElementById("host")!;
  writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  dispose = mountAnnotationToolbar(host);
  button("Annotate page").click();
});

afterEach(() => dispose());

describe("annotation toolbar", () => {
  it("exports all four targets with their comments and browser context", async () => {
    const save = document.querySelector("main button") as HTMLButtonElement;
    const cancel = document.getElementById("cancel")!;
    const press = vi.fn();
    const beginGesture = vi.fn();
    save.addEventListener("click", press);
    save.addEventListener("pointerdown", beginGesture);

    button("Page").click();
    addComment("Tighten page spacing");

    button("Element").click();
    save.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    save.click();
    expect(beginGesture).not.toHaveBeenCalled();
    expect(press).not.toHaveBeenCalled();
    addComment("Use a shorter label");

    button("Group").click();
    key(save, "Enter");
    expect(button("Use selection").disabled).toBe(true);
    key(cancel, "Enter");
    button("Use selection").click();
    addComment("Align these actions");

    button("Region").click();
    const drawing = document.activeElement!;
    key(drawing, "ArrowRight");
    key(drawing, "Enter");
    addComment("Add a summary here");

    button("Copy AI prompt").click();
    const prompt = writeText.mock.calls[0][0] as string;
    const saved: PageAnnotation[] = JSON.parse(prompt.split("\n\n")[1]);
    expect(saved.map(annotation => annotation.target.kind)).toEqual(["page", "element", "group", "region"]);
    expect(saved.map(annotation => annotation.comment)).toEqual([
      "Tighten page spacing", "Use a shorter label", "Align these actions", "Add a summary here",
    ]);
    expect(saved[1]).toMatchObject({ path: "/review", target: { element: { label: "Save" } } });
    const elementTarget = saved[1].target;
    if (elementTarget.kind !== "element") throw new Error("Expected an element target");
    expect(document.querySelector(elementTarget.element.selector)).toBe(save);
    expect(saved[2].target).toMatchObject({ elements: [elementTarget.element, { selector: '[id="cancel"]' }] });
    expect(saved[3].target).toMatchObject({ bounds: { x: 8, y: 0, width: 160, height: 96 } });
    expect(prompt).not.toContain("token=private");
    await vi.waitFor(() => expect(host.textContent).toContain("Prompt copied."));
  });

  it("provides a selectable fallback and resets selection on cancel or unmount", async () => {
    writeText.mockRejectedValueOnce(new Error("Denied"));
    button("Page").click();
    addComment("Change the heading");
    button("Copy AI prompt").click();
    const fallback = host.querySelector<HTMLTextAreaElement>(".acc-annotation-prompt")!;
    await vi.waitFor(() => expect(fallback.hidden).toBe(false));
    expect(fallback.selectionEnd).toBe(fallback.value.length);

    button("Element").click();
    key(document.body, "Escape");
    const save = document.querySelector("main button") as HTMLButtonElement;
    const press = vi.fn();
    save.addEventListener("click", press);
    save.click();
    expect(press).toHaveBeenCalledTimes(1);

    button("Element").click();
    dispose();
    save.click();
    expect(press).toHaveBeenCalledTimes(2);
    expect(host.children).toHaveLength(0);
  });

  it("keeps copy and saved comments available when the toolbar reopens", () => {
    button("Page").click();
    addComment("Adjust the layout");

    const launcher = button("Annotate page (1)");
    const copy = button("Copy AI prompt");
    const review = host.querySelector("ol")!;
    expect(copy.hidden).toBe(false);
    expect(review.hidden).toBe(false);

    launcher.click();
    expect(launcher.getAttribute("aria-expanded")).toBe("false");
    expect(copy.hidden).toBe(true);
    expect(review.hidden).toBe(true);

    launcher.click();
    expect(launcher.getAttribute("aria-expanded")).toBe("true");
    expect(copy.hidden).toBe(false);
    expect(review.hidden).toBe(false);
    expect(review.textContent).toContain("Adjust the layout");
  });

  it("uses a movable selection bar and restores the full editor after picking a group", () => {
    const panel = host.querySelector(".acc-annotation-panel")!;
    const targets = host.querySelector<HTMLElement>(".acc-annotation-actions")!;
    button("Group").click();
    expect(panel.hasAttribute("data-picking")).toBe(true);
    expect(targets.hidden).toBe(true);
    expect(button("Copy AI prompt").closest<HTMLElement>(".acc-annotation-header")!.hidden).toBe(true);

    const [save, cancel] = document.querySelectorAll<HTMLButtonElement>("main button");
    save.click();
    expect(host.querySelector(".acc-annotation-hint")!.textContent).toBe("1 selected");
    button("Move bar").click();
    expect(panel.hasAttribute("data-picker-bottom")).toBe(true);
    cancel.click();
    expect(host.querySelector(".acc-annotation-hint")!.textContent).toBe("2 selected");
    button("Use selection").click();
    expect(panel.hasAttribute("data-picking")).toBe(false);
    expect(targets.hidden).toBe(false);
    expect(document.activeElement).toBe(host.querySelector(".acc-annotation-editor textarea"));

    key(document.activeElement!, "Escape");
    expect(panel.hasAttribute("data-picker-bottom")).toBe(false);
    expect(document.activeElement).toBe(button("Group"));
  });
});
