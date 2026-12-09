export type AnnotationBounds = { x: number; y: number; width: number; height: number };

export type AnnotationElement = {
  selector: string;
  label?: string;
};

export type AnnotationTarget =
  | { kind: "page" }
  | { kind: "element"; element: AnnotationElement }
  | { kind: "group"; elements: AnnotationElement[] }
  | { kind: "region"; bounds: AnnotationBounds; elements: AnnotationElement[] };

export type PageAnnotation = {
  path: string;
  viewport: { width: number; height: number; scrollX: number; scrollY: number };
  target: AnnotationTarget;
  comment: string;
};

/** Formats comments and their targets as a standalone handoff for a coding assistant. */
export function formatAnnotationPrompt(annotations: readonly PageAnnotation[]): string {
  return [
    "Apply the UI changes described in these page annotations. Locate the corresponding source components, make the requested changes, and verify the result at the recorded viewport sizes.",
    "Selectors and labels identify rendered targets. Region bounds are document-relative CSS pixels, and scroll offsets describe the viewport at capture time.",
    "",
    JSON.stringify(annotations, null, 2),
  ].join("\n");
}

const targetLabels = {
  page: "Page",
  element: "Element",
  region: "Region",
  group: "Group",
} as const;

const targetHints = {
  page: "",
  element: "Click an element or focus it and press Enter.",
  region: "Drag to select a region.",
  group: "Select at least two elements.",
};

const landmarkSelector = "[data-annotation-id],h1,h2,h3,button,a,input,select,textarea,article,section,nav,main,aside,img";
const minimumRegionSize = 8;

function escapeSelector(value: string) {
  return value.replace(/[^a-z0-9_-]/giu, character => "\\" + character.codePointAt(0)!.toString(16) + " ");
}

function describeElement(element: Element): AnnotationElement {
  const path: string[] = [];
  for (let node: Element | null = element; node; node = node.parentElement) {
    const stableId = node.getAttribute("data-annotation-id");
    const stableSelector = stableId
      ? `[data-annotation-id="${escapeSelector(stableId)}"]`
      : node.id ? `[id="${escapeSelector(node.id)}"]` : null;
    if (stableSelector && node.ownerDocument.querySelectorAll(stableSelector).length === 1) {
      path.unshift(stableSelector);
      break;
    }
    const tag = escapeSelector(node.localName);
    const siblings = Array.from(node.parentElement?.children ?? []).filter(sibling => sibling.localName === node?.localName);
    path.unshift(siblings.length > 1 ? `${tag}:nth-of-type(${siblings.indexOf(node) + 1})` : tag);
  }
  const label = element.getAttribute("data-annotation-label") || element.getAttribute("aria-label");
  return { selector: path.join(" > "), ...(label ? { label: label.slice(0, 160) } : {}) };
}

function boundsFromPoints(start: { x: number; y: number }, end: { x: number; y: number }): AnnotationBounds {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(start.x - end.x),
    height: Math.abs(start.y - end.y),
  };
}

/** Mounts the shared toolbar in a browser and returns its cleanup function. */
export function mountAnnotationToolbar(host: HTMLElement): () => void {
  const document = host.ownerDocument;
  const view = document.defaultView;
  if (!view) return () => undefined;

  const listeners = new view.AbortController();
  const on = { signal: listeners.signal };
  let mode: AnnotationTarget["kind"] | null = null;
  let expanded = false;
  let selected = new Set<Element>();
  let target: AnnotationTarget | null = null;
  let capture: Pick<PageAnnotation, "path" | "viewport"> | null = null;
  let region: AnnotationBounds | null = null;
  let hovered: Element | null = null;
  let drag: { id: number; x: number; y: number } | null = null;
  let visibleAnnotation: PageAnnotation | null = null;
  let annotations: PageAnnotation[] = [];

  function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  }

  function button(label: string, handler: () => void, style = "quiet") {
    const node = element("button", "acc-annotation-button");
    node.type = "button";
    node.dataset.style = style;
    node.textContent = label;
    node.addEventListener("click", handler, on);
    return node;
  }

  const root = element("div", "acc-annotation");
  const toolbar = element("section", "acc-annotation-panel");
  toolbar.setAttribute("aria-label", "Page annotations");
  const header = element("div", "acc-annotation-header");
  const actions = element("div", "acc-annotation-actions");
  actions.setAttribute("role", "group");
  actions.setAttribute("aria-label", "Annotation targets");
  const details = element("div", "acc-annotation-details");
  const picker = element("div", "acc-annotation-picker");
  const pickerActions = element("div", "acc-annotation-footer");
  const hint = element("p", "acc-annotation-hint");
  hint.setAttribute("role", "status");
  const status = element("div", "acc-annotation-status");
  status.setAttribute("role", "status");
  const drawing = element("div", "acc-annotation-drawing");
  drawing.tabIndex = 0;
  drawing.setAttribute("aria-label", "Draw an annotation region");
  drawing.setAttribute("aria-description", "Use arrow keys to move the region, Shift and arrow keys to resize it, and Enter to confirm.");
  const outlines = element("div", "acc-annotation-outlines");
  outlines.setAttribute("aria-hidden", "true");
  const editor = element("form", "acc-annotation-editor");
  const commentLabel = element("label");
  commentLabel.textContent = "Requested change";
  const comment = element("textarea");
  comment.rows = 3;
  comment.required = true;
  commentLabel.append(comment);
  const submit = button("Add comment", () => undefined, "primary");
  submit.type = "submit";
  const editorActions = element("div", "acc-annotation-footer");
  editorActions.append(button("Cancel", () => reset(true)), submit);
  editor.append(commentLabel, editorActions);
  const review = element("ol", "acc-annotation-comments");
  const manualCopy = element("textarea", "acc-annotation-prompt");
  manualCopy.readOnly = true;
  manualCopy.setAttribute("aria-label", "Annotation prompt");
  manualCopy.hidden = true;

  const open = button("Annotate page", () => {
    expanded = !expanded;
    if (!expanded) {
      visibleAnnotation = null;
      manualCopy.hidden = true;
      status.textContent = "";
      renderReview();
      reset();
    } else {
      render();
      modeButtons[0].focus();
    }
  }, "launcher");

  const modeButtons = (Object.keys(targetLabels) as AnnotationTarget["kind"][]).map(kind => {
    const control = button(targetLabels[kind], () => start(kind), "target");
    control.dataset.annotationMode = kind;
    return control;
  });
  const confirm = button("Use selection", () => {
    const elements = [...selected].filter(node => node.isConnected);
    if (mode === "group" && elements.length >= 2) {
      choose({ kind: "group", elements: elements.map(describeElement) });
    }
  }, "primary");
  const cancel = button("Cancel", () => reset(true));
  const moveBar = button("Move bar", () => {
    const atBottom = toolbar.toggleAttribute("data-picker-bottom");
    moveBar.setAttribute("aria-label", atBottom ? "Move selection bar to top" : "Move selection bar to bottom");
  });
  const copy = button("Copy AI prompt", () => void copyPrompt(), "primary");

  header.append(open, copy);
  actions.append(...modeButtons);
  pickerActions.append(moveBar, cancel, confirm);
  picker.append(hint, pickerActions);
  details.append(picker, editor, review, manualCopy);
  toolbar.append(header, actions, details, status);
  root.append(drawing, outlines, toolbar);
  host.append(root);

  function currentPage() {
    return {
      path: view!.location.pathname,
      viewport: { width: view!.innerWidth, height: view!.innerHeight, scrollX: view!.scrollX, scrollY: view!.scrollY },
    };
  }

  function reset(restoreFocus = false) {
    const activeMode = mode;
    if (drag && drawing.hasPointerCapture(drag.id)) drawing.releasePointerCapture(drag.id);
    mode = null;
    toolbar.removeAttribute("data-picker-bottom");
    moveBar.setAttribute("aria-label", "Move selection bar to bottom");
    status.textContent = "";
    selected = new Set();
    hovered = null;
    target = null;
    capture = null;
    region = null;
    drag = null;
    comment.value = "";
    render();
    if (restoreFocus) modeButtons.find(control => control.dataset.annotationMode === activeMode)?.focus();
  }

  function start(kind: AnnotationTarget["kind"]) {
    visibleAnnotation = null;
    manualCopy.hidden = true;
    renderReview();
    reset();
    mode = kind;
    if (kind === "page") {
      choose({ kind });
      return;
    }
    render();
    if (kind === "region") drawing.focus();
    else cancel.focus();
  }

  function choose(nextTarget: AnnotationTarget) {
    target = nextTarget;
    capture = currentPage();
    hovered = null;
    render();
    comment.focus();
  }

  function render() {
    const picking = target ? null : mode;
    const count = [...selected].filter(node => node.isConnected).length;
    toolbar.toggleAttribute("data-expanded", expanded);
    toolbar.toggleAttribute("data-picking", !!picking);
    open.setAttribute("aria-expanded", String(expanded));
    header.hidden = !!picking;
    actions.hidden = !expanded || !!picking;
    copy.hidden = !expanded;
    drawing.hidden = picking !== "region";
    hint.textContent = picking === "group" && count ? `${count} selected` : picking ? targetHints[picking] : "";
    cancel.setAttribute("aria-description", picking === "group"
      ? "Press Enter on a focused element to include or remove it." : "");
    picker.hidden = !picking;
    confirm.hidden = !(picking && mode === "group");
    confirm.disabled = count < 2;
    editor.hidden = !target;
    review.hidden = !expanded || mode !== null || annotations.length === 0;
    status.hidden = !!picking;
    copy.disabled = annotations.length === 0;
    copy.dataset.style = mode ? "quiet" : "primary";
    open.textContent = annotations.length ? `Annotate page (${annotations.length})` : "Annotate page";
    for (const control of modeButtons) {
      control.disabled = !!target;
      control.setAttribute("aria-pressed", String(control.dataset.annotationMode === mode));
    }
    paint();
  }

  function paint() {
    const boxes: { bounds: AnnotationBounds; preview: boolean }[] = [];
    for (const node of selected) {
      if (node.isConnected) boxes.push({ bounds: node.getBoundingClientRect(), preview: false });
    }
    if (hovered?.isConnected && !selected.has(hovered)) {
      boxes.push({ bounds: hovered.getBoundingClientRect(), preview: true });
    }
    if (region) {
      boxes.push({
        bounds: { ...region, x: region.x - view!.scrollX, y: region.y - view!.scrollY },
        preview: !target,
      });
    }
    if (visibleAnnotation?.path === view!.location.pathname) {
      const saved = visibleAnnotation.target;
      const targets = saved.kind === "element" ? [saved.element] : saved.kind === "group" ? saved.elements : [];
      for (const item of targets) {
        const node = document.querySelector(item.selector);
        if (node) boxes.push({ bounds: node.getBoundingClientRect(), preview: false });
      }
      if (saved.kind === "region") {
        boxes.push({
          bounds: { ...saved.bounds, x: saved.bounds.x - view!.scrollX, y: saved.bounds.y - view!.scrollY },
          preview: false,
        });
      }
    }

    outlines.replaceChildren(...boxes.map(({ bounds, preview }) => {
      const box = element("div", "acc-annotation-outline");
      box.toggleAttribute("data-preview", preview);
      box.style.left = bounds.x + "px";
      box.style.top = bounds.y + "px";
      box.style.width = bounds.width + "px";
      box.style.height = bounds.height + "px";
      return box;
    }));
  }

  function renderReview() {
    review.replaceChildren(...annotations.map(annotation => {
      const item = element("li");
      const summary = button(`${targetLabels[annotation.target.kind]} · ${annotation.path}`, () => {
        reset();
        visibleAnnotation = visibleAnnotation === annotation ? null : annotation;
        for (const control of Array.from(review.querySelectorAll<HTMLButtonElement>("[aria-pressed]"))) {
          control.setAttribute("aria-pressed", String(control === summary && !!visibleAnnotation));
        }
        status.textContent = visibleAnnotation && annotation.path !== view!.location.pathname
          ? `Open ${annotation.path} to see this target.`
          : "";
        paint();
      }, "summary");
      summary.setAttribute("aria-pressed", String(visibleAnnotation === annotation));
      const note = element("p");
      note.textContent = annotation.comment;
      const remove = button("Remove", () => {
        annotations = annotations.filter(item => item !== annotation);
        if (visibleAnnotation === annotation) visibleAnnotation = null;
        manualCopy.hidden = true;
        renderReview();
        render();
        open.focus();
        status.textContent = "Comment removed.";
      });
      remove.setAttribute("aria-label", `Remove ${targetLabels[annotation.target.kind].toLowerCase()} comment: ${annotation.comment}`);
      item.append(summary, note, remove);
      return item;
    }));
  }

  async function copyPrompt() {
    const prompt = formatAnnotationPrompt(annotations);
    const copiedAnnotations = annotations;
    manualCopy.hidden = true;
    try {
      await view!.navigator.clipboard.writeText(prompt);
      if (!listeners.signal.aborted && !actions.hidden) status.textContent = "Prompt copied. Paste it into your AI chat.";
    } catch {
      if (listeners.signal.aborted || actions.hidden || annotations !== copiedAnnotations) return;
      manualCopy.value = prompt;
      manualCopy.hidden = false;
      manualCopy.focus();
      manualCopy.select();
      status.textContent = "Clipboard unavailable. Copy the selected prompt.";
    }
  }

  function hit(node: EventTarget | null) {
    if (!(node instanceof view!.Element) || root.contains(node) || node === document.documentElement) return null;
    return node.closest("[data-annotation-id]") ?? node;
  }

  function isPickingElement() {
    return !target && (mode === "element" || mode === "group");
  }

  function pick(event: Event) {
    if (!isPickingElement()) return;
    const node = hit(event.target);
    if (!node) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (mode === "element") {
      selected.add(node);
      choose({ kind: "element", element: describeElement(node) });
    } else {
      if (selected.has(node)) selected.delete(node);
      else selected.add(node);
      render();
    }
  }

  function finishRegion() {
    if (!region || region.width < minimumRegionSize || region.height < minimumRegionSize) {
      region = null;
      paint();
      return;
    }
    const bounds = region;
    const elements = Array.from(document.querySelectorAll(landmarkSelector))
      .filter(node => {
        if (root.contains(node)) return false;
        const box = node.getBoundingClientRect();
        const x = box.x + view!.scrollX + box.width / 2;
        const y = box.y + view!.scrollY + box.height / 2;
        return box.width > 0 && box.height > 0 && x >= bounds.x && x <= bounds.x + bounds.width &&
          y >= bounds.y && y <= bounds.y + bounds.height;
      }).slice(0, 12).map(describeElement);
    choose({ kind: "region", bounds, elements });
  }

  editor.addEventListener("submit", event => {
    event.preventDefault();
    const text = comment.value.trim();
    if (!target || !capture || !text) return;
    annotations = [...annotations, { ...capture, target, comment: text }];
    manualCopy.hidden = true;
    renderReview();
    reset(true);
    status.textContent = "Comment added.";
  }, on);

  document.addEventListener("pointerdown", event => {
    if (isPickingElement() && hit(event.target)) event.stopImmediatePropagation();
  }, { ...on, capture: true });
  document.addEventListener("click", pick, { ...on, capture: true });
  document.addEventListener("pointermove", event => {
    if (!isPickingElement()) return;
    const node = hit(event.target);
    if (node !== hovered) {
      hovered = node;
      paint();
    }
  }, on);
  document.addEventListener("keydown", event => {
    if (!mode) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      reset(true);
    } else if (event.key === "Enter" && !event.repeat && !event.isComposing &&
      !(event.target instanceof view!.Element && event.target.closest("input,textarea,select,[contenteditable=true]"))) {
      pick(event);
    }
  }, { ...on, capture: true });
  view.addEventListener("scroll", paint, { ...on, capture: true, passive: true });
  view.addEventListener("resize", paint, on);

  drawing.addEventListener("pointerdown", event => {
    if (drag || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.pageX, y: event.pageY };
    drawing.setPointerCapture(event.pointerId);
    region = boundsFromPoints(drag, drag);
    paint();
  }, on);
  drawing.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) return;
    region = boundsFromPoints(drag, { x: event.pageX, y: event.pageY });
    paint();
  }, on);
  drawing.addEventListener("pointerup", event => {
    if (drag?.id !== event.pointerId) return;
    region = boundsFromPoints(drag, { x: event.pageX, y: event.pageY });
    drag = null;
    finishRegion();
  }, on);
  function cancelDrag(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;
    drag = null;
    region = null;
    paint();
  }
  drawing.addEventListener("pointercancel", cancelDrag, on);
  drawing.addEventListener("lostpointercapture", cancelDrag, on);

  drawing.addEventListener("keydown", event => {
    const offsets: Partial<Record<string, [number, number]>> = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] };
    if (event.key === "Enter") {
      event.preventDefault();
      finishRegion();
      return;
    }
    const offset = offsets[event.key];
    if (!offset || drag) return;
    event.preventDefault();
    const [dx, dy] = offset;
    const width = Math.min(view!.innerWidth, 160);
    const height = Math.min(view!.innerHeight, 96);
    region ??= { x: view!.scrollX, y: view!.scrollY, width, height };
    if (event.shiftKey) {
      region.width = Math.max(minimumRegionSize, Math.min(view!.scrollX + view!.innerWidth - region.x, region.width + dx));
      region.height = Math.max(minimumRegionSize, Math.min(view!.scrollY + view!.innerHeight - region.y, region.height + dy));
    } else {
      region.x = Math.max(view!.scrollX, Math.min(view!.scrollX + view!.innerWidth - region.width, region.x + dx));
      region.y = Math.max(view!.scrollY, Math.min(view!.scrollY + view!.innerHeight - region.height, region.y + dy));
    }
    paint();
  }, on);

  render();
  return () => {
    listeners.abort();
    root.remove();
  };
}
