import {
  SearchQuery, closeSearchPanel, findNext, findPrevious, getSearchQuery, openSearchPanel, replaceAll, replaceNext, search, searchPanelOpen, setSearchQuery,
} from "@codemirror/search";
import { EditorSelection, EditorState, type Extension } from "@codemirror/state";
import { EditorView, type Panel, type ViewUpdate, runScopeHandlers } from "@codemirror/view";
import { outsideInk } from "../ink/block";
import { h, svg } from "../ui/dom";

/** Matches are not counted past this many, nor past this many characters: a very long note is not walked to its end for a number. */
const COUNT_LIMIT = 999;
const COUNT_SPAN = 1_000_000;

const icon = (paths: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const ICON_UP = icon('<path d="M6 14.5l6-6 6 6"/>');
const ICON_DOWN = icon('<path d="M6 9.5l6 6 6-6"/>');
const ICON_REPLACE = icon('<path d="M4 8h13l-3-3M20 16H7l3 3"/>');
const ICON_CLOSE = icon('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>');

type Match = { from: number; to: number };

/** The first match at or after `from`, or the first in the note when there is none after it. */
function matchFrom(state: EditorState, query: SearchQuery, from: number): Match | null {
  const after = query.getCursor(state, from).next();
  if (!after.done) return after.value;
  const first = query.getCursor(state).next();
  return first.done ? null : first.value;
}

/**
 * "2 of 7" when the selection is a match, "7 found" when it is not, "No matches", or nothing without a word.
 * Where only the start of a very long note was counted, the number ends in "+", and nothing is said about none.
 */
function countText(state: EditorState): string {
  const query = getSearchQuery(state);
  if (!query.valid) return "";
  const selection = state.selection.main;
  const partial = state.doc.length > COUNT_SPAN;
  const cursor = query.getCursor(state, 0, Math.min(state.doc.length, COUNT_SPAN));
  let total = 0;
  let at = 0;
  for (let step = cursor.next(); !step.done; step = cursor.next()) {
    total++;
    if (step.value.from === selection.from && step.value.to === selection.to) at = total;
    if (total > COUNT_LIMIT) return `${COUNT_LIMIT}+`;
  }
  if (partial) return total ? `${at ? `${at} of ` : ""}${total}+` : "";
  if (!total) return "No matches";
  return at ? `${at} of ${total}` : `${total} found`;
}

/**
 * The find bar. It is CodeMirror's search panel with a face of our own, sized for a thumb: CodeMirror keeps the
 * word, marks the matches and moves between them; this draws the fields and buttons.
 */
function findPanel(view: EditorView): Panel {
  const canReplace = !view.state.readOnly;
  let query = getSearchQuery(view.state);

  const field = (label: string) =>
    h("input", {
      class: "pc-find-input", type: "text", "aria-label": label, placeholder: label, enterkeyhint: "search",
      autocapitalize: "off", autocomplete: "off", autocorrect: "off", spellcheck: "false",
    });
  const button = (label: string, face: string, run: () => void) => {
    const el = h("button", { type: "button", class: "pc-find-btn", "aria-label": label }, svg(face));
    // Cancelling pointerdown keeps the focus in the field, so the keyboard stays open.
    el.addEventListener("pointerdown", (event) => event.preventDefault());
    el.addEventListener("click", run);
    return el;
  };
  const action = (label: string, run: () => void) => {
    const el = h("button", { type: "button", class: "pc-find-do" }, label);
    el.addEventListener("pointerdown", (event) => event.preventDefault());
    el.addEventListener("click", run);
    return el;
  };

  const find = field("Find");
  find.value = query.search;
  const count = h("span", { class: "pc-find-count", role: "status" }, countText(view.state));
  const replace = canReplace ? field("Replace with") : null;
  if (replace) replace.value = query.replace;

  /** Takes the word from the fields. With `jump`, the selection goes to the first match from where it is. */
  const commit = (jump: boolean, flags: { caseSensitive?: boolean; wholeWord?: boolean } = {}) => {
    const next = new SearchQuery({ search: find.value, replace: replace?.value ?? "", literal: true,
      caseSensitive: query.caseSensitive, wholeWord: query.wholeWord, test: outsideInk, ...flags });
    if (next.eq(query)) return;
    query = next;
    const match = jump && next.valid ? matchFrom(view.state, next, view.state.selection.main.from) : null;
    view.dispatch({
      effects: match ? [setSearchQuery.of(next), EditorView.scrollIntoView(match.from, { y: "center" })] : setSearchQuery.of(next),
      selection: match ? EditorSelection.single(match.from, match.to) : undefined,
      userEvent: "select.search",
    });
  };
  find.addEventListener("input", () => commit(true));
  replace?.addEventListener("input", () => commit(false));

  const replaceRow = replace
    ? h("div", { class: "pc-find-row pc-find-replace" }, replace, action("Replace", () => replaceNext(view)), action("All", () => replaceAll(view)))
    : null;
  if (replaceRow) replaceRow.hidden = true;
  const showReplace = replaceRow
    ? button("Show replace", ICON_REPLACE, () => {
      replaceRow.hidden = !replaceRow.hidden;
      showReplace!.setAttribute("aria-expanded", String(!replaceRow.hidden));
    })
    : null;
  showReplace?.setAttribute("aria-expanded", "false");

  const option = (label: string, key: "caseSensitive" | "wholeWord") => {
    const toggle = action(label, () => commit(true, { [key]: !query[key] }));
    toggle.setAttribute("aria-pressed", String(query[key]));
    return toggle;
  };
  const matchCase = option("Match case", "caseSensitive");
  const whole = option("Whole word", "wholeWord");
  const dom = h("div", { class: "pc-find", role: "search" },
    h("div", { class: "pc-find-row" },
      find,
      button("Previous match", ICON_UP, () => findPrevious(view)),
      button("Next match", ICON_DOWN, () => findNext(view)),
      showReplace,
      button("Close find", ICON_CLOSE, () => closeSearchPanel(view)),
    ),
    h("div", { class: "pc-find-options" }, matchCase, whole, count),
    replaceRow,
  );

  dom.addEventListener("keydown", (event) => {
    if (runScopeHandlers(view, event, "search-panel")) return event.preventDefault();
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (event.target === replace) replaceNext(view);
    else if (event.shiftKey) findPrevious(view);
    else findNext(view);
  });

  return {
    dom,
    top: true,
    mount() {
      find.focus();
      find.select();
    },
    update(update: ViewUpdate) {
      // The word can also change from outside: opening find with a word selected looks for that word.
      const now = getSearchQuery(update.state);
      const asked = !now.eq(query);
      if (asked) {
        query = now;
        find.value = now.search;
        if (replace) replace.value = now.replace;
      }
      matchCase.setAttribute("aria-pressed", String(query.caseSensitive));
      whole.setAttribute("aria-pressed", String(query.wholeWord));
      // Counting reads the note. Scrolling and focus changes come through here too, and change no number.
      if (asked || update.docChanged || update.selectionSet || getSearchQuery(update.startState) !== now) count.textContent = countText(update.state);
    },
  };
}

/** Any query, also the one CodeMirror makes of a selected word, passes over the data of drawings. */
const passOverInk = EditorState.transactionFilter.of((tr) => {
  let query: SearchQuery | null = null;
  for (const effect of tr.effects) if (effect.is(setSearchQuery)) query = effect.value;
  if (!query || query.test === outsideInk) return tr;
  const { search, replace, caseSensitive, literal, regexp, wholeWord } = query;
  // The last query of a transaction counts.
  return [tr, { effects: setSearchQuery.of(new SearchQuery({ search, replace, caseSensitive, literal, regexp, wholeWord, test: outsideInk })) }];
});

/** The search state, with the find bar as its panel. Words are looked for as typed, never as a pattern. */
export function findBar(): Extension {
  return [search({ top: true, literal: true, createPanel: findPanel }), passOverInk];
}

/** Opens the find bar, or goes back to its field when it is open already. */
export function openFind(view: EditorView): boolean {
  openSearchPanel(view);
  const input = view.dom.querySelector<HTMLInputElement>(".pc-find-input");
  if (input && input !== view.root.activeElement) {
    input.focus();
    input.select();
  }
  return true;
}

/** Closes the find bar. False when there was none. */
export function closeFind(view: EditorView): boolean {
  if (!searchPanelOpen(view.state)) return false;
  closeSearchPanel(view);
  return true;
}
