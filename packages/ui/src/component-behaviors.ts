import { mountCalendar as calendar } from "./component-calendar.js";

/**
 * Client-side enhancements for the catalog's semantic HTML. The adapters both
 * use this module and dispose the returned listener scope when they unmount.
 */
const behaviors = {
  accordion, avatar, calendar, carousel, codeBlock, combobox, contextMenu, dialog,
  dialogTrigger, hoverCard, menu, messageScroller, otp, popoverTrigger, questionnaire, resizable,
  sidebarTrigger, tabs, toast, toggle, toggleGroup, tooltip,
};

export type ComponentBehavior = keyof typeof behaviors;
export type ComponentValueEvent = CustomEvent<{ value: string }>;

interface PopoverElement extends HTMLElement {
  showPopover(options?: { source: HTMLElement }): void;
}

export function attachComponentBehavior(name: ComponentBehavior, root: HTMLElement): () => void {
  const View = root.ownerDocument.defaultView;
  if (!View) return () => {};
  const controller = new View.AbortController();
  behaviors[name](root, controller.signal);
  return () => controller.abort();
}

function target(event: Event): Element | null {
  const element = event.target as Element | null;
  return element?.nodeType === 1 ? element : null;
}

function elements<T extends HTMLElement = HTMLElement>(root: ParentNode, selector: string): T[] {
  return Array.from(root.querySelectorAll<T>(selector));
}

function command(root: HTMLElement, value: string) {
  const EventType = root.ownerDocument.defaultView!.CustomEvent;
  root.dispatchEvent(new EventType("acc-change", { bubbles: true, detail: { value } }));
}

function navigate(event: KeyboardEvent, items: HTMLElement[], current: Element | null, vertical = false) {
  const index = items.findIndex(item => item === current);
  const rtl = current && current.ownerDocument.defaultView?.getComputedStyle(current).direction === "rtl";
  const next = vertical ? "ArrowDown" : rtl ? "ArrowLeft" : "ArrowRight";
  const previous = vertical ? "ArrowUp" : rtl ? "ArrowRight" : "ArrowLeft";
  switch (event.key) {
    case "Home": return items[0];
    case "End": return items.at(-1);
    case next: return items[(index + 1) % items.length];
    case previous: return items[index <= 0 ? items.length - 1 : index - 1];
    default: return undefined;
  }
}

function accordion(root: HTMLElement, signal: AbortSignal) {
  root.addEventListener("toggle", event => {
    const item = target(event);
    if (item?.parentElement !== root || item.tagName !== "DETAILS" || !item.hasAttribute("open")) return;
    if (root.hasAttribute("data-multiple")) return;
    for (const open of elements<HTMLDetailsElement>(root, ":scope > details[open]")) {
      if (open !== item) open.open = false;
    }
  }, { capture: true, signal });
}

function avatar(root: HTMLElement, signal: AbortSignal) {
  const update = () => {
    const image = root.querySelector("img");
    root.toggleAttribute("data-image-loaded", Boolean(image?.complete && image.naturalWidth));
  };
  for (const name of ["load", "error"]) root.addEventListener(name, update, { capture: true, signal });
  update();
}

function dialogTrigger(root: HTMLElement, signal: AbortSignal) {
  const document = root.ownerDocument;
  root.addEventListener("click", () => {
    const dialog = document.getElementById(root.getAttribute("aria-controls") ?? "") as HTMLDialogElement | null;
    if (dialog?.tagName === "DIALOG" && !dialog.open) dialog.showModal();
  }, { signal });
}

function dialog(root: HTMLElement, signal: AbortSignal) {
  root.addEventListener("click", event => {
    const close = target(event)?.closest("[data-acc-close]");
    if (close?.closest("dialog") === root) (root as HTMLDialogElement).close();
  }, { signal });
}

function carousel(root: HTMLElement, signal: AbortSignal) {
  root.addEventListener("click", event => {
    const button = target(event)?.closest("[data-acc-slide]");
    if (button?.closest(".acc-carousel") !== root) return;
    const track = root.querySelector<HTMLElement>("[data-acc-track]");
    if (!track) return;
    const rtl = track.ownerDocument.defaultView?.getComputedStyle(track).direction === "rtl";
    const direction = button.getAttribute("data-acc-slide") === "previous" ? -1 : 1;
    track.scrollBy({ left: track.clientWidth * direction * (rtl ? -1 : 1) });
  }, { signal });
}

function codeBlock(root: HTMLElement, signal: AbortSignal) {
  root.addEventListener("click", async event => {
    const button = target(event)?.closest<HTMLElement>("[data-acc-copy]");
    const code = root.querySelector("pre");
    if (button?.closest(".acc-code-block") !== root || !code) return;
    const status = root.querySelector("[data-acc-copy-status]");
    try {
      await root.ownerDocument.defaultView!.navigator.clipboard.writeText(code.textContent ?? "");
      if (!signal.aborted && status) status.textContent = "Copied";
    } catch {
      if (!signal.aborted && status) status.textContent = "Copy failed";
    }
  }, { signal });
}

function otp(root: HTMLElement, signal: AbortSignal) {
  const input = root as HTMLInputElement;
  function sanitize() {
    if (input.inputMode !== "numeric") return;
    const position = input.selectionStart;
    const digits = input.value.replace(/[^0-9]/g, "");
    if (digits === input.value) return;
    const nextPosition = position == null ? null : input.value.slice(0, position).replace(/[^0-9]/g, "").length;
    input.value = digits;
    if (nextPosition != null) input.setSelectionRange(nextPosition, nextPosition);
  }
  root.addEventListener("input", event => {
    if (!(event as InputEvent).isComposing) sanitize();
  }, { capture: true, signal });
  root.addEventListener("compositionend", sanitize, { signal });
}

function tabs(root: HTMLElement, signal: AbortSignal) {
  function allTabs() {
    return elements<HTMLButtonElement>(root, '[role="tab"]').filter(tab => tab.closest(".acc-tabs") === root);
  }

  function select(tab: HTMLButtonElement) {
    const id = tab.getAttribute("aria-controls");
    for (const item of allTabs()) {
      item.tabIndex = item === tab ? 0 : -1;
      item.setAttribute("aria-selected", String(item === tab));
    }
    for (const panel of elements(root, '[role="tabpanel"]')) {
      if (panel.closest(".acc-tabs") === root) panel.hidden = panel.id !== id;
    }
  }

  const initial = allTabs().filter(tab => !tab.disabled);
  const first = initial.find(tab => tab.getAttribute("aria-selected") === "true") ?? initial[0];
  if (first) select(first);

  root.addEventListener("click", event => {
    const tab = target(event)?.closest<HTMLButtonElement>('[role="tab"]');
    if (tab?.closest(".acc-tabs") === root && !tab.disabled) select(tab);
  }, { signal });

  root.addEventListener("keydown", event => {
    const tab = target(event)?.closest<HTMLButtonElement>('[role="tab"]');
    if (tab?.closest(".acc-tabs") !== root) return;
    const list = tab.closest('[role="tablist"]');
    if (!list) return;
    const items = allTabs().filter(item => !item.disabled && item.closest('[role="tablist"]') === list);
    const next = navigate(event, items, tab, list.getAttribute("aria-orientation") === "vertical") as HTMLButtonElement | undefined;
    if (!next) return;
    event.preventDefault();
    select(next);
    next.focus();
  }, { signal });
}

function toggle(root: HTMLElement, signal: AbortSignal) {
  if (!root.hasAttribute("aria-pressed")) root.setAttribute("aria-pressed", "false");
  root.addEventListener("click", () => {
    if (root.closest(".acc-toggle-group")) return;
    const pressed = root.getAttribute("aria-pressed") !== "true";
    root.setAttribute("aria-pressed", String(pressed));
    command(root, String(pressed));
  }, { signal });
}

function toggleGroup(root: HTMLElement, signal: AbortSignal) {
  const members = () => elements<HTMLButtonElement>(root, ".acc-toggle").filter(button =>
    !button.disabled && button.closest(".acc-toggle-group") === root);
  root.addEventListener("click", event => {
    const button = target(event)?.closest<HTMLButtonElement>(".acc-toggle");
    if (button?.closest(".acc-toggle-group") !== root || button.disabled) return;
    const pressed = button.getAttribute("aria-pressed") !== "true";
    if (!root.hasAttribute("data-multiple")) {
      for (const member of members()) member.setAttribute("aria-pressed", "false");
    }
    button.setAttribute("aria-pressed", String(pressed));
    command(root, button.value);
  }, { signal });

  root.addEventListener("keydown", event => {
    const current = target(event)?.closest(".acc-toggle");
    if (current?.closest(".acc-toggle-group") !== root) return;
    const next = navigate(event, members(), current, root.dataset.orientation === "vertical");
    if (!next) return;
    event.preventDefault();
    next.focus();
  }, { signal });
}

function combobox(root: HTMLElement, signal: AbortSignal) {
  const input = root.querySelector<HTMLInputElement>("[data-acc-search]");
  const list = root.querySelector<HTMLElement>("[data-acc-options]");
  if (!input || !list?.id) return;
  const isCommand = root.classList.contains("acc-command");
  const options = () => elements<HTMLButtonElement>(list, "[data-acc-option]");
  let active: HTMLButtonElement | undefined;

  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", list.id);
  list.setAttribute("role", "listbox");

  function highlight(option?: HTMLButtonElement) {
    active = option;
    for (const choice of options()) choice.setAttribute("aria-selected", String(choice === active));
    if (active?.id) input!.setAttribute("aria-activedescendant", active.id);
    else input!.removeAttribute("aria-activedescendant");
  }

  function open(show: boolean) {
    list!.hidden = !show;
    input!.setAttribute("aria-expanded", String(show));
    if (!show) highlight();
  }

  function filter(query: string) {
    const needle = query.trim().toLocaleLowerCase();
    options().forEach((option, index) => {
      option.id ||= list!.id + "-option-" + index;
      option.tabIndex = -1;
      option.setAttribute("role", "option");
      option.hidden = !(option.dataset.label ?? option.textContent ?? "").toLocaleLowerCase().includes(needle);
    });
    highlight();
  }

  function choose(option: HTMLButtonElement) {
    if (option.disabled) return;
    if (!isCommand) input!.value = option.dataset.label ?? option.textContent?.trim() ?? "";
    input!.focus();
    open(isCommand);
    command(root, option.value);
  }

  filter(isCommand ? input.value : "");
  open(isCommand);

  input.addEventListener("focus", () => open(true), { signal });
  input.addEventListener("click", () => open(true), { signal });
  input.addEventListener("input", () => {
    filter(input.value);
    open(true);
  }, { signal });
  input.addEventListener("keydown", event => {
    if (event.key === "Escape" && !list.hidden) {
      event.preventDefault();
      event.stopPropagation();
      open(false);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      open(true);
      const next = navigate(event, options().filter(option => !option.hidden && !option.disabled), active ?? null, true);
      highlight(next as HTMLButtonElement | undefined);
      next?.scrollIntoView?.({ block: "nearest" });
    } else if (event.key === "Enter" && active && !list.hidden) {
      event.preventDefault();
      choose(active);
    }
  }, { signal });

  list.addEventListener("click", event => {
    const option = target(event)?.closest<HTMLButtonElement>("[data-acc-option]");
    if (option && list.contains(option)) choose(option);
  }, { signal });
  root.addEventListener("focusout", event => {
    if (!isCommand && !root.contains(event.relatedTarget as Node | null)) open(false);
  }, { signal });

  const observer = new root.ownerDocument.defaultView!.MutationObserver(() => filter(input.value));
  observer.observe(list, { childList: true, subtree: true, characterData: true });
  signal.addEventListener("abort", () => observer.disconnect(), { once: true });
}

function menu(root: HTMLElement, signal: AbortSignal) {
  const menuSelector = "[data-acc-menu]";
  const menus = elements<PopoverElement>(root, menuSelector);
  const items = (panel: HTMLElement) => elements(panel, "[data-acc-menu-item]").filter(item =>
    !item.matches(":disabled, [aria-disabled=true], [hidden]") && item.closest(menuSelector) === panel);
  const targetId = (trigger: HTMLButtonElement) => trigger.getAttribute("popovertarget") ?? trigger.getAttribute("aria-controls");
  const triggerSelector = "button[popovertarget], button[aria-controls]";
  const triggers = () => elements<HTMLButtonElement>(root, triggerSelector).filter(trigger =>
    !trigger.disabled && menus.some(panel => panel.id === targetId(trigger)));
  let opener: HTMLElement | undefined;

  const menubar = root.classList.contains("acc-menubar");
  const menuButtons = triggers();
  for (const trigger of menuButtons) trigger.setAttribute("aria-haspopup", "menu");
  if (menubar) {
    root.setAttribute("role", "menubar");
    for (const [index, trigger] of menuButtons.entries()) {
      trigger.setAttribute("role", "menuitem");
      trigger.tabIndex = index === 0 ? 0 : -1;
    }
    root.addEventListener("focusin", event => {
      const active = target(event);
      if (active && menuButtons.includes(active as HTMLButtonElement)) {
        for (const button of menuButtons) button.tabIndex = button === active ? 0 : -1;
      }
    }, { signal });
  }

  for (const panel of menus) {
    panel.setAttribute("role", "menu");
    panel.addEventListener("beforetoggle", event => {
      if ((event as ToggleEvent).newState !== "open") return;
      const active = root.ownerDocument.activeElement;
      opener = active instanceof root.ownerDocument.defaultView!.HTMLElement && !panel.contains(active) ? active : undefined;
      for (const item of elements(panel, "[data-acc-menu-item]")) {
        item.setAttribute("role", "menuitem");
        item.tabIndex = -1;
      }
    }, { signal });
    panel.addEventListener("toggle", event => {
      if ((event as ToggleEvent).newState === "open") items(panel)[0]?.focus();
    }, { signal });
  }

  root.addEventListener("keydown", event => {
    const panel = target(event)?.closest<PopoverElement>(menuSelector);
    if (panel && menus.includes(panel)) {
      const next = navigate(event, items(panel), target(event), true);
      if (next) {
        event.preventDefault();
        next.focus();
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        panel.hidePopover();
        opener?.focus();
      }
      return;
    }
    const trigger = target(event)?.closest<HTMLButtonElement>(triggerSelector);
    if (trigger && triggers().includes(trigger) && event.key === "ArrowDown") {
      event.preventDefault();
      const panel = menus.find(item => item.id === targetId(trigger));
      if (panel && !panel.matches(":popover-open")) panel.showPopover({ source: trigger });
    }
    if (menubar && trigger) {
      const next = navigate(event, triggers(), trigger);
      if (next && event.key !== "ArrowDown") {
        event.preventDefault();
        next.focus();
      }
    }
  }, { signal });

  root.addEventListener("click", event => {
    const item = target(event)?.closest("[data-acc-menu-item]");
    const panel = item?.closest<PopoverElement>(menuSelector);
    if (!panel || !menus.includes(panel) || !items(panel).some(enabled => enabled === item)) return;
    panel.hidePopover();
    if (root.ownerDocument.activeElement === root.ownerDocument.body) opener?.focus();
  }, { signal });
}

function contextMenu(root: HTMLElement, signal: AbortSignal) {
  menu(root, signal);
  const panel = root.querySelector<HTMLElement>("[data-acc-menu]");
  if (!panel) return;
  root.addEventListener("contextmenu", event => {
    if (target(event)?.closest("[data-acc-menu]")) return;
    event.preventDefault();
    const bounds = root.getBoundingClientRect();
    const x = event.clientX || bounds.left;
    const y = event.clientY || bounds.top;
    const view = root.ownerDocument.defaultView!;
    if (!panel.matches(":popover-open")) panel.showPopover();
    panel.style.left = Math.max(0, Math.min(x, view.innerWidth - panel.offsetWidth)) + "px";
    panel.style.top = Math.max(0, Math.min(y, view.innerHeight - panel.offsetHeight)) + "px";
  }, { signal });
}

function hoverCard(root: HTMLElement, signal: AbortSignal) {
  const panel = root.querySelector<PopoverElement>("[popover]");
  const trigger = root.querySelector<HTMLElement>("button, a[href]");
  if (!panel || !trigger) return;
  const view = root.ownerDocument.defaultView!;
  let closeTimer = 0;
  const show = () => {
    view.clearTimeout(closeTimer);
    if (!panel.matches(":popover-open")) panel.showPopover({ source: trigger });
  };
  const hide = () => {
    view.clearTimeout(closeTimer);
    closeTimer = view.setTimeout(() => {
      if (!root.contains(root.ownerDocument.activeElement) && panel.matches(":popover-open")) panel.hidePopover();
    }, 150);
  };
  root.addEventListener("pointerenter", show, { signal });
  root.addEventListener("pointerleave", hide, { signal });
  root.addEventListener("focusin", show, { signal });
  root.addEventListener("focusout", hide, { signal });
  signal.addEventListener("abort", () => view.clearTimeout(closeTimer), { once: true });
}

function messageScroller(root: HTMLElement, signal: AbortSignal) {
  let follow = true;
  function scrollToEnd() {
    root.scrollTop = root.scrollHeight;
  }
  root.addEventListener("scroll", () => {
    follow = root.scrollHeight - root.clientHeight - root.scrollTop <= 24;
    root.toggleAttribute("data-at-end", follow);
  }, { passive: true, signal });
  const observer = new root.ownerDocument.defaultView!.MutationObserver(() => {
    if (follow) scrollToEnd();
  });
  observer.observe(root, { childList: true, subtree: true, characterData: true });
  scrollToEnd();
  signal.addEventListener("abort", () => observer.disconnect(), { once: true });
}

function toast(root: HTMLElement, signal: AbortSignal) {
  const view = root.ownerDocument.defaultView!;
  const duration = Number(root.dataset.duration);
  let timeout = 0;
  const dismiss = () => {
    root.hidden = true;
    root.dispatchEvent(new view.Event("acc-dismiss", { bubbles: true }));
  };
  function start() {
    view.clearTimeout(timeout);
    if (duration > 0 && !root.hidden) timeout = view.setTimeout(dismiss, duration);
  }
  function pause() { view.clearTimeout(timeout); }
  root.addEventListener("click", event => {
    if (target(event)?.closest("[data-acc-dismiss]")?.closest(".acc-toast") === root) {
      pause();
      dismiss();
    }
  }, { signal });
  root.addEventListener("pointerenter", pause, { signal });
  root.addEventListener("pointerleave", () => {
    if (!root.contains(root.ownerDocument.activeElement)) start();
  }, { signal });
  root.addEventListener("focusin", pause, { signal });
  root.addEventListener("focusout", event => {
    if (!root.contains(event.relatedTarget as Node | null) && !root.matches(":hover")) start();
  }, { signal });
  signal.addEventListener("abort", pause, { once: true });
  start();
}

function questionnaire(root: HTMLElement, signal: AbortSignal) {
  const steps = elements<HTMLFieldSetElement>(root, ".acc-questionnaire-step").filter(step =>
    step.closest(".acc-questionnaire") === root);
  if (!steps.length) return;
  let current = 0;
  function show(index: number, focus: boolean) {
    current = index;
    steps.forEach((step, position) => { step.hidden = position !== index; });
    for (const previous of elements<HTMLButtonElement>(root, '[data-acc-step="previous"]')) previous.disabled = index === 0;
    for (const next of elements(root, '[data-acc-step="next"]')) next.hidden = index === steps.length - 1;
    for (const submit of elements(root, '[data-acc-step="submit"]')) submit.hidden = index !== steps.length - 1;
    const progress = root.querySelector<HTMLProgressElement>("[data-acc-step-progress]");
    if (progress) {
      progress.max = steps.length;
      progress.value = index + 1;
    }
    if (focus) {
      const legend = steps[index].querySelector("legend");
      legend?.setAttribute("tabindex", "-1");
      legend?.focus();
    }
  }
  function validate(step: HTMLFieldSetElement) {
    const controls = Array.from(step.elements) as HTMLInputElement[];
    return controls.every(control => !control.willValidate || control.reportValidity());
  }
  const form = root as HTMLFormElement;
  const originalValidation = form.noValidate;
  form.noValidate = true;
  root.addEventListener("submit", event => {
    if (current < steps.length - 1) {
      event.preventDefault();
      if (validate(steps[current])) show(current + 1, true);
      return;
    }
    const invalid = steps.findIndex(step =>
      (Array.from(step.elements) as HTMLInputElement[]).some(control => control.willValidate && !control.validity.valid));
    if (invalid !== -1) {
      event.preventDefault();
      show(invalid, true);
      validate(steps[invalid]);
    }
  }, { capture: true, signal });

  root.addEventListener("click", event => {
    const button = target(event)?.closest("[data-acc-step]");
    if (button?.closest(".acc-questionnaire") !== root) return;
    const action = button.getAttribute("data-acc-step");
    if (action === "previous" && current > 0) show(current - 1, true);
    if (action === "next" && current < steps.length - 1 && validate(steps[current])) show(current + 1, true);
  }, { signal });
  signal.addEventListener("abort", () => { form.noValidate = originalValidation; }, { once: true });
  show(0, false);
}

function resizable(root: HTMLElement, signal: AbortSignal) {
  const handle = root.querySelector<HTMLElement>(":scope > [data-acc-handle]");
  if (!handle) return;
  const vertical = root.dataset.orientation === "vertical";
  const limit = (value: string | undefined, fallback: number) => {
    const number = Number(value);
    return value && Number.isFinite(number) ? Math.max(0, Math.min(100, number)) : fallback;
  };
  const min = limit(root.dataset.min, 15);
  const max = Math.max(min, limit(root.dataset.max, 85));
  let value = 50;
  let pointer: number | undefined;
  let start = 0;
  let startValue = 0;
  const rtl = !vertical && root.ownerDocument.defaultView!.getComputedStyle(root).direction === "rtl";
  function resize(size: number) {
    value = Math.max(min, Math.min(max, Math.round(size)));
    root.style.setProperty("--_acc-split", value + "%");
    handle!.setAttribute("aria-valuenow", String(value));
  }

  handle.setAttribute("aria-orientation", vertical ? "horizontal" : "vertical");
  handle.setAttribute("aria-valuemin", String(min));
  handle.setAttribute("aria-valuemax", String(max));
  resize(limit(root.dataset.size, 50));
  handle.addEventListener("keydown", event => {
    const keyboard = event as KeyboardEvent;
    const increase = vertical ? "ArrowDown" : rtl ? "ArrowLeft" : "ArrowRight";
    const decrease = vertical ? "ArrowUp" : rtl ? "ArrowRight" : "ArrowLeft";
    switch (keyboard.key) {
      case increase: resize(value + 5); break;
      case decrease: resize(value - 5); break;
      case "Home": resize(min); break;
      case "End": resize(max); break;
      default: return;
    }
    event.preventDefault();
  }, { signal });

  handle.addEventListener("pointerdown", event => {
    if (pointer != null || event.button !== 0) return;
    pointer = event.pointerId;
    start = vertical ? event.clientY : event.clientX;
    startValue = value;
    handle.setPointerCapture(pointer);
  }, { signal });
  handle.addEventListener("pointermove", event => {
    if (pointer !== event.pointerId) return;
    const bounds = root.getBoundingClientRect();
    const length = vertical ? bounds.height : bounds.width;
    const position = vertical ? event.clientY : event.clientX;
    if (length) resize(startValue + (position - start) * 100 / length * (rtl ? -1 : 1));
  }, { signal });
  handle.addEventListener("lostpointercapture", () => { pointer = undefined; }, { signal });
}

function sidebarTrigger(root: HTMLElement, signal: AbortSignal) {
  const region = () => root.ownerDocument.getElementById(root.getAttribute("aria-controls") ?? "");
  const update = () => root.setAttribute("aria-expanded", String(region()?.hidden === false));
  root.addEventListener("click", () => {
    const sidebar = region();
    if (!sidebar) return;
    sidebar.hidden = !sidebar.hidden;
    update();
  }, { signal });
  update();
}

function tooltip(root: HTMLElement, signal: AbortSignal) {
  root.addEventListener("keydown", event => {
    if (event.key === "Escape" && !root.hasAttribute("data-dismissed")) {
      event.stopPropagation();
      root.setAttribute("data-dismissed", "");
    }
  }, { signal });
  for (const name of ["focusin", "pointerenter"]) {
    root.addEventListener(name, () => root.removeAttribute("data-dismissed"), { signal });
  }
}

function popoverTrigger(root: HTMLElement, signal: AbortSignal) {
  const update = () => {
    const id = root.getAttribute("aria-controls");
    if (id) root.setAttribute("popovertarget", id);
    else root.removeAttribute("popovertarget");
  };
  if (root.hasAttribute("popovertarget")) return;
  const observer = new root.ownerDocument.defaultView!.MutationObserver(update);
  observer.observe(root, { attributes: true, attributeFilter: ["aria-controls"] });
  update();
  signal.addEventListener("abort", () => observer.disconnect(), { once: true });
}
