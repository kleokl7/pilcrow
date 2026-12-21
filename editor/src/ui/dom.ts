type Child = Node | string | null | undefined | false;

/** Small DOM builder: h("button", { class: "x", "aria-label": "More" }, "text"). */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  for (const child of children) if (child) el.append(child);
  return el;
}

export function svg(markup: string): HTMLElement {
  const span = document.createElement("span");
  span.className = "pc-icon";
  span.innerHTML = markup;
  return span;
}

/** The mark: a pilcrow whose second stroke is the text cursor. Also the button that shows the Markdown source. */
export const PILCROW = '<svg viewBox="0 0 96 96" aria-hidden="true"><path class="g-ink" d="M54 20H43a17 17 0 0 0 0 34h3v24h8z"/><rect class="g-caret" x="63" y="15" width="7" height="66" rx="3.5"/></svg>';
export const ICON_BACK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';

/** "Weekly review.md" → "Weekly review". */
export function displayName(name: string): string {
  return name.replace(/\.(md|markdown|txt)$/i, "");
}

const two = (n: number) => String(n).padStart(2, "0");

/** 24-hour clock time, "14:02". */
export function clockTime(at: number): string {
  const d = new Date(at);
  return `${two(d.getHours())}:${two(d.getMinutes())}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Midnight at the start of the day `at` falls on, or of the day before it. */
function startOfDay(at: number, daysBefore = 0): number {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysBefore).getTime();
}

/** "3 Nov", with the year when it is another one: "3 Nov 2025". */
function dayName(at: number, now: number): string {
  const then = new Date(at);
  const day = `${then.getDate()} ${MONTHS[then.getMonth()]}`;
  return then.getFullYear() === new Date(now).getFullYear() ? day : `${day} ${then.getFullYear()}`;
}

/** A moment to go back to: "14:02" today, otherwise with its day: "yesterday, 14:02", "3 Nov, 14:02". */
export function dayAndTime(at: number, now = Date.now()): string {
  if (at >= startOfDay(now)) return clockTime(at);
  return `${at >= startOfDay(now, 1) ? "yesterday" : dayName(at, now)}, ${clockTime(at)}`;
}

/** "Just now", "12 min ago", "2 h ago", "Yesterday", "3 Nov", "3 Nov 2025". */
export function relativeTime(at: number, now = Date.now()): string {
  const minutes = Math.floor((now - at) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (at >= startOfDay(now) || minutes < 6 * 60) return `${Math.floor(minutes / 60)} h ago`;
  return at >= startOfDay(now, 1) ? "Yesterday" : dayName(at, now);
}
