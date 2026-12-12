import type { RecentNote, SortOrder, Template } from "../bridge";
import { PILCROW, clockTime, displayName, h, relativeTime, svg } from "./dom";
import { type Icon, icon, iconButton } from "./icons";
import { landscape } from "./landscape";
import { templateList } from "./templates";

export interface LibraryState {
  query: string;
  sort: SortOrder;
}

export const sortLabels = { latest: "Latest first", oldest: "Oldest first", name: "Name A–Z" };

interface HomeHandlers {
  onOpen(): void;
  onNew(): void;
  onTemplate(template: Template): void;
  onRecent(id: string): void;
  onOptions(note: RecentNote): void;
  onMenu(): void;
  onDrafts(): void;
  onSort(): void;
}

function fileIcon(name: string): Icon {
  if (/\.(csv|tsv|tab)$/i.test(name)) return "grid";
  if (/\.x?html?$/i.test(name)) return "code";
  if (/\.svg$/i.test(name)) return "image";
  return "markdown";
}

/** The same metadata and file icons are used for drafts and recent files. */
export function noteRow(opts: { name: string; second: string; unsaved?: boolean; lost?: boolean; at: number; onTap(): void }): HTMLElement {
  const status = opts.unsaved || opts.lost;
  const type = fileIcon(opts.name);
  const row = h("button", { type: "button", class: "pc-note", title: opts.name },
    h("span", { class: "pc-tile " + type }, icon(type)),
    h("span", { class: "pc-note-text" },
      h("span", { class: "pc-note-name" }, displayName(opts.name)),
      h("span", { class: "pc-meta" },
        status ? icon("alert") : opts.second === "This phone" ? icon("phone") : opts.second === "Drive" ? icon("cloud") : null,
        opts.second ? h("span", { class: status ? "pc-note-place unsaved" : "pc-note-place" }, opts.second) : null,
        h("time", { datetime: new Date(opts.at).toISOString() }, relativeTime(opts.at))),
    ));
  row.addEventListener("click", opts.onTap);
  return row;
}

export function renderHome(recents: RecentNote[], state: LibraryState, on: HomeHandlers) {
  const masthead = h("header", { class: "pc-home-head" }, landscape(),
    h("div", { class: "pc-home-nav" },
      h("h1", { class: "pc-brand" }, svg(PILCROW), "Pilcrow"),
      iconButton("Recent drafts", "history", on.onDrafts),
      iconButton("More", "more", on.onMenu)));
  const list = h("div", { class: "pc-home-list" });
  const open = h("button", { type: "button", class: "pc-btn quiet" }, icon("folder"), "Open a note");
  open.addEventListener("click", on.onOpen);
  const create = h("button", { type: "button", class: "pc-btn primary" }, icon("plus"), "New note");
  create.addEventListener("click", on.onNew);
  const el = h("div", { class: "pc-screen pc-home" },
    h("div", { class: "pc-home-scroll" }, masthead, list),
    h("div", { class: "pc-home-actions" }, open, create));

  if (!recents.length) {
    el.classList.add("pc-welcome");
    state.query = "";
    list.append(h("div", { class: "pc-intro" }, h("h2", {}, "Your first note"),
      h("p", {}, "Open a file from your phone or Drive. Pilcrow saves edits right where you opened it.")),
      templateList(on.onTemplate));
    return { el, clearSearch: () => false };
  }

  // A tablet has room for the templates beside the list. Phones reach them from More.
  el.append(templateList(on.onTemplate));
  const input = h("input", { type: "search", "aria-label": "Search recent notes", placeholder: "Search recent notes",
    autocapitalize: "off", autocomplete: "off", spellcheck: "false", enterkeyhint: "search" });
  const clear = iconButton("Clear search", "close", () => {
    clearSearch();
    input.focus();
  });
  const search = h("div", { class: "pc-search", role: "search" }, icon("search"), input, clear);
  masthead.after(search);
  input.value = state.query;
  const sort = h("button", { type: "button", class: "pc-sort", "aria-label": "Sort notes" }, icon("sort"), sortLabels[state.sort]);
  sort.addEventListener("click", on.onSort);

  const row = (note: RecentNote) => h("div", { class: "pc-entry" }, noteRow({
    name: note.name,
    second: note.unsavedAt !== null ? `Unsaved changes from ${clockTime(note.unsavedAt)}` : note.lost ? "No access. Tap to find it again" : note.place,
    unsaved: note.unsavedAt !== null,
    lost: note.lost,
    at: note.openedAt,
    onTap: () => on.onRecent(note.id),
  }), iconButton("Options for " + displayName(note.name), "more", () => on.onOptions(note)));

  const draw = () => {
    const q = state.query.trim().toLocaleLowerCase();
    clear.hidden = !state.query;
    el.classList.toggle("pc-searching", !!state.query);
    const matches = recents.filter((r) => !q || [r.name, r.place].some((s) => s.toLocaleLowerCase().includes(q)));
    matches.sort((a, b) => state.sort === "name" ? a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
      : state.sort === "latest" ? b.openedAt - a.openedAt : a.openedAt - b.openedAt);
    list.replaceChildren();
    function section(title: string, rows: RecentNote[], pinned = false) {
      if (!rows.length) return;
      const heading = h("h2", {}, pinned ? icon("pin") : null, title);
      list.append(h("div", { class: "pc-section" }, heading, list.childElementCount ? null : sort), ...rows.map(row));
    }
    if (q) section(`Results (${matches.length})`, matches);
    else {
      section("Pinned", matches.filter((r) => r.pinned), true);
      section("Recent notes", matches.filter((r) => !r.pinned));
    }
    if (!matches.length) {
      list.append(h("div", { class: "pc-no-results", role: "status" }, icon("search"), h("h2", {}, "No matching notes"),
        h("p", {}, "Try another file name or storage location.")));
    }
  };
  const clearSearch = () => {
    if (!state.query) return false;
    input.value = state.query = "";
    draw();
    return true;
  };
  input.addEventListener("input", () => { state.query = input.value; draw(); });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape") { event.preventDefault(); clearSearch(); }
    if (event.key === "Enter") input.blur();
  });
  draw();
  return { el, clearSearch };
}
