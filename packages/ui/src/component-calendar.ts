function day(date: Date) {
  return [String(date.getFullYear()).padStart(4, "0"), String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")].join("-");
}

function parseDate(value = "") {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(value + "T12:00:00");
  return Number.isFinite(date.getTime()) && day(date) === value ? date : undefined;
}

/** Populate the calendar's owned content with an accessible month view. */
export function mountCalendar(root: HTMLElement, signal: AbortSignal) {
  const document = root.ownerDocument;
  const locale = root.closest("[lang]")?.getAttribute("lang") || undefined;
  const format = (options: Intl.DateTimeFormatOptions) => {
    try {
      return new Intl.DateTimeFormat(locale, options);
    } catch {
      return new Intl.DateTimeFormat(undefined, options);
    }
  };
  const monthFormat = format({ month: "long", year: "numeric" });
  const dayFormat = format({ dateStyle: "full" });
  const weekdayFormat = format({ weekday: "short" });
  const today = day(new Date());
  const minimum = parseDate(root.dataset.min);
  const maximum = parseDate(root.dataset.max);
  const disabled = (date: Date) => Boolean((minimum && date < minimum) || (maximum && date > maximum));
  let selected = parseDate(root.dataset.value);
  let active = selected ?? parseDate(today)!;
  if (minimum && active < minimum) active = minimum;
  if (maximum && active > maximum) active = maximum;

  const header = document.createElement("div");
  header.className = "acc-calendar-header";
  const previous = document.createElement("button");
  const next = document.createElement("button");
  const title = document.createElement("span");
  title.setAttribute("aria-live", "polite");
  previous.type = next.type = "button";
  previous.setAttribute("aria-label", "Previous month");
  next.setAttribute("aria-label", "Next month");
  previous.textContent = "‹";
  next.textContent = "›";
  header.append(previous, title, next);
  const table = document.createElement("table");
  const weekdays = table.createTHead().insertRow();
  const start = Number(root.dataset.weekStartsOn ?? 0);
  const weekStart = Number.isInteger(start) && start >= 0 && start <= 6 ? start : 0;
  for (let index = 0; index < 7; index++) {
    const heading = document.createElement("th");
    heading.scope = "col";
    heading.textContent = weekdayFormat.format(new Date(2024, 0, 7 + (weekStart + index) % 7));
    weekdays.append(heading);
  }
  const body = table.createTBody();
  root.append(header, table);
  signal.addEventListener("abort", () => { header.remove(); table.remove(); }, { once: true });

  function monthOffset(offset: number) {
    const result = new Date(active);
    const requestedDay = result.getDate();
    result.setDate(1);
    result.setMonth(result.getMonth() + offset);
    const end = new Date(result);
    end.setMonth(end.getMonth() + 1, 0);
    result.setDate(Math.min(requestedDay, end.getDate()));
    return result;
  }

  function move(date: Date, moveFocus: boolean) {
    if (minimum && date < minimum) date = minimum;
    if (maximum && date > maximum) date = maximum;
    active = date;
    render(moveFocus);
  }

  function render(moveFocus: boolean) {
    const first = new Date(active);
    first.setDate(1);
    const last = new Date(first);
    last.setMonth(last.getMonth() + 1, 0);
    title.textContent = monthFormat.format(active);
    table.setAttribute("aria-label", title.textContent);
    previous.disabled = Boolean(minimum && first <= minimum);
    next.disabled = Boolean(maximum && last >= maximum);

    const offset = (first.getDay() - weekStart + 7) % 7;
    const cursor = new Date(first);
    cursor.setDate(1 - offset);
    body.replaceChildren();
    for (let rowIndex = 0; rowIndex < Math.ceil((last.getDate() + offset) / 7); rowIndex++) {
      const row = body.insertRow();
      for (let index = 0; index < 7; index++) {
        const cell = row.insertCell();
        if (cursor.getMonth() === active.getMonth()) {
          const button = document.createElement("button");
          const value = day(cursor);
          button.type = "button";
          button.dataset.day = value;
          button.textContent = String(cursor.getDate());
          button.setAttribute("aria-label", dayFormat.format(cursor));
          button.setAttribute("aria-pressed", String(Boolean(selected && day(selected) === value)));
          if (value === today) button.setAttribute("aria-current", "date");
          button.disabled = disabled(cursor);
          button.tabIndex = value === day(active) ? 0 : -1;
          cell.append(button);
        }
        cursor.setDate(cursor.getDate() + 1);
      }
    }
    if (moveFocus) body.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
  }

  previous.addEventListener("click", () => move(monthOffset(-1), false), { signal });
  next.addEventListener("click", () => move(monthOffset(1), false), { signal });
  body.addEventListener("click", event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-day]");
    const date = parseDate(button?.dataset.day);
    if (!date || disabled(date)) return;
    selected = active = date;
    const value = day(date);
    render(true);
    root.dispatchEvent(new document.defaultView!.CustomEvent("acc-change", { bubbles: true, detail: { value } }));
  }, { signal });
  body.addEventListener("keydown", event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-day]");
    const date = parseDate(button?.dataset.day);
    if (!date) return;
    const rtl = document.defaultView!.getComputedStyle(root).direction === "rtl";
    const weekday = (date.getDay() - weekStart + 7) % 7;
    const increments: Record<string, number> = {
      ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1, ArrowUp: -7, ArrowDown: 7,
      Home: -weekday, End: 6 - weekday,
    };
    if (event.key === "PageUp" || event.key === "PageDown") {
      event.preventDefault();
      move(monthOffset((event.key === "PageUp" ? -1 : 1) * (event.shiftKey ? 12 : 1)), true);
    } else if (Object.hasOwn(increments, event.key)) {
      event.preventDefault();
      date.setDate(date.getDate() + increments[event.key]);
      move(date, true);
    }
  }, { signal });
  render(false);
}
