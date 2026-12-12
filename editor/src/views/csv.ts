import { h } from "../ui/dom";
import { icon } from "../ui/icons";

/** Rows and columns past these are left out of the table; the source view has them all. */
export const MAX_ROWS = 1000;
export const MAX_COLUMNS = 200;

/** Splits CSV text into rows of cells: quoted cells may hold the delimiter, doubled quotes and line breaks (RFC 4180). */
export function parseCsv(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let fieldStart = true;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && fieldStart) {
      quoted = true;
      fieldStart = false;
    } else if (c === delimiter) {
      row.push(cell);
      cell = "";
      fieldStart = true;
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      fieldStart = true;
    } else {
      cell += c;
      fieldStart = false;
    }
  }
  if (!fieldStart || cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** Tab for .tsv files; otherwise whichever of comma, semicolon and tab the first line has most of, outside quotes. */
export function delimiterFor(name: string, text: string): string {
  if (/\.(tsv|tab)$/i.test(name)) return "\t";
  const counts: Record<string, number> = { ",": 0, ";": 0, "\t": 0 };
  let quoted = false;
  for (const c of text) {
    if (c === '"') quoted = !quoted;
    else if (!quoted && (c === "\n" || c === "\r")) break;
    else if (!quoted && c in counts) counts[c]++;
  }
  return Object.entries(counts).reduce((best, next) => (next[1] > best[1] ? next : best), [",", 0] as [string, number])[0];
}

const NUMBER = /^[-+]?[$€£¥]?\d[\d,.\s]*%?$/;

/** The table view of a CSV file: the first row as the header, numbers aligned right. Cells are always plain text. */
export function renderCsv(text: string, name: string): HTMLElement {
  const rows = parseCsv(text, delimiterFor(name, text));
  if (!rows.length) return h("div", { class: "pc-csv" }, h("p", { class: "pc-empty" }, "This file is empty."));
  // A loop, not Math.max(...rows): spreading a long file overflows the engine's argument list.
  let columns = 0;
  for (const r of rows) columns = Math.max(columns, r.length);
  const width = Math.min(columns, MAX_COLUMNS);
  const [header, ...body] = rows;
  const shown = body.slice(0, MAX_ROWS);
  const numeric = Array.from({ length: width }, (_, col) => {
    const values = shown.map((r) => (r[col] ?? "").trim()).filter((v) => v !== "");
    return values.length > 0 && values.every((v) => NUMBER.test(v));
  });
  const cell = (tag: "th" | "td", value: string | undefined, col: number) => h(tag, numeric[col] ? { class: "pc-num" } : {}, value ?? "");
  const line = (tag: "th" | "td", r: string[]) => h("tr", {}, ...Array.from({ length: width }, (_, col) => cell(tag, r[col], col)));

  // Only reorder and hide preview rows. The user's file and editor state retain their original order.
  const records = shown.map((r) => ({ values: r, el: line("td", r) }));
  const tbody = h("tbody", {}, ...records.map(r => r.el));
  const labels = line("th", header);
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  let active = -1;
  let direction = 0;
  const parseNumber = (value: string) => Number(value.replace(/[$€£¥,%\s]/g, ""));
  Array.from(labels.cells).forEach((th, i) => {
    const label = header[i] || `Column ${i + 1}`;
    const button = h("button", { type: "button", "aria-label": "Sort by " + label }, label);
    th.replaceChildren(button);
    th.scope = "col";
    th.setAttribute("aria-sort", "none");
    button.addEventListener("click", () => {
      direction = active !== i ? 1 : direction === 1 ? -1 : direction === -1 ? 0 : 1;
      active = i;
      for (const cell of labels.cells) cell.setAttribute("aria-sort", "none");
      th.setAttribute("aria-sort", direction === 1 ? "ascending" : direction === -1 ? "descending" : "none");
      const order = records.slice();
      if (direction) order.sort((a, b) => {
        const left = a.values[i] ?? "", right = b.values[i] ?? "";
        if (!left || !right) return Number(!left) - Number(!right);
        const diff = numeric[i] ? parseNumber(left) - parseNumber(right) : NaN;
        return direction * (Number.isNaN(diff) ? collator.compare(left, right) : diff);
      });
      tbody.replaceChildren(...order.map(r => r.el));
      scroll.scrollTop = 0;
    });
  });
  const query = h("input", { type: "search", placeholder: "Filter rows", "aria-label": "Filter rows", autocapitalize: "off" });
  const result = h("span", { role: "status" });
  const table = h("table", { class: "pc-table pc-csv-table" }, h("thead", {}, labels), tbody);
  const scroll = h("div", { class: "pc-table-scroll" }, table);
  const el = h("div", { class: "pc-csv" }, h("div", { class: "pc-filter" }, icon("search"), query, result), scroll);
  const filter = () => {
    const needle = query.value.toLocaleLowerCase().trim();
    let visible = 0;
    for (const record of records) {
      record.el.hidden = !!needle && !record.values.some((v, i) => i < width && v.toLocaleLowerCase().includes(needle));
      if (!record.el.hidden) visible++;
    }
    result.textContent = needle ? `${visible} of ${shown.length}` : `${visible} ${visible === 1 ? "row" : "rows"}`;
    scroll.scrollTop = 0;
  };
  query.addEventListener("input", filter);
  filter();
  const count = (n: number) => n.toLocaleString("en-US");
  if (body.length > shown.length) {
    el.append(h("p", { class: "pc-csv-more" }, `Showing the first ${count(shown.length)} of ${count(body.length)} rows. The source has them all.`));
  }
  if (columns > width) {
    el.append(h("p", { class: "pc-csv-more" }, `Showing the first ${count(width)} of ${count(columns)} columns. The source has them all.`));
  }
  return el;
}
