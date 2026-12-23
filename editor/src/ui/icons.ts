import { h, svg } from "./dom";

const paths = {
  history: '<path d="M3 5v5h5M3.4 10a9 9 0 1 1 1 6M12 7v5l3 2"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.8"/><path d="m16 16 5 5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  sort: '<path d="M3 6h12M3 11h9M3 16h5M18 10v10m-3.5-3.5L18 20l3.5-3.5"/>',
  more: '<path stroke-width="2.6" d="M12 5.5v.01M12 12v.01M12 18.5v.01"/>',
  next: '<path d="m9 6 6 6-6 6"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
  folder: '<path d="M3 18V5.5A1.5 1.5 0 0 1 4.5 4h5l2 2.5H19a2 2 0 0 1 2 2V10M3 18l2.5-8H22l-2.5 8.5a2 2 0 0 1-2 1.5H5a2 2 0 0 1-2-2Z"/>',
  pin: '<path d="m15 3 6 6-2-1-5 6 .5 3.5-8-8L10 10l6-5-1-2ZM10.5 13.5 4 20"/>',
  unpin: '<path d="M3 3l18 18M5 20l5-5M9 9l-4 2 8 8 2-4M13 7l3-3 5 5-3 3"/>',
  remove: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
  markdown: '<path d="M6 2.5h8L19.5 8v11.5a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-15A2 2 0 0 1 6.5 2.5ZM14 3v5h5M8.5 12h7m-7 4H13"/>',
  code: '<path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m4 19 5-5 2 2 5-6 5 6"/>',
  grid: '<rect x="2.5" y="4" width="19" height="16" rx="2"/><path d="M3 9h18M3 14.5h18M9 9v11"/>',
  cloud: '<path d="M7 18h10a4.5 4.5 0 0 0 1-8.9A6.5 6.5 0 0 0 5.5 10 4 4 0 0 0 7 18Z"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18.5h2"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5V13m0 3.5v.01"/>',
  outline: '<path d="M9 5h12M9 12h8M9 19h12"/><path stroke-width="3" d="M3.5 5h.01M3.5 12h.01M3.5 19h.01"/>',
  lines: '<path d="M10 6h11M10 12h11M10 18h11M3 5l2-1v5m-2 6a1.6 1.6 0 0 1 3 1c0 1-2 2-3 3h3"/>',
  appearance: '<path d="M3 7h18M3 17h18"/><circle cx="8" cy="7" r="3" fill="var(--paper)"/><circle cx="16" cy="17" r="3" fill="var(--paper)"/>',
  templates: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M10 9v12"/>',
  daily: '<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M2 12h2m16 0h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5"/>',
  meeting: '<path d="M4 17c-1.5-1.5-2-3.5-2-5.5 0-4.5 4-8 10-8s10 3.5 10 8-4 8-10 8c-1.5 0-3-.2-4-.6L3 21l1-4Z"/><path d="M8 10h8m-8 3.5h5"/>',
  checklist: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="m7.5 12 3 3 6-6"/>',
  pen: '<path d="M4 20l1.2-4.6L15.6 5a2 2 0 0 1 2.8 0l.6.6a2 2 0 0 1 0 2.8L8.6 18.8z"/><path d="M13.6 7l3.4 3.4M14 20h6"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v10a1 1 0 0 0 1 1h1"/>',
};

export type Icon = keyof typeof paths;

export function icon(name: Icon) {
  return svg(`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`);
}

export function iconButton(label: string, name: Icon, run: () => void) {
  const button = h("button", { type: "button", class: "pc-iconbtn", "aria-label": label, title: label }, icon(name));
  button.addEventListener("click", run);
  return button;
}
