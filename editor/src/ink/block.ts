import { isolateHistory } from "@codemirror/commands";
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import {
  Annotation, type ChangeSpec, EditorSelection, EditorState, type Extension, Facet, Prec, type Range, StateEffect, StateField, type TransactionSpec,
} from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, WidgetType, keymap } from "@codemirror/view";
import type { SyntaxNodeRef, Tree } from "@lezer/common";
import { type Drawing, INK_INFO, inkBlock, inkData, parseInk } from "./format";
import { inkSvg, inkView } from "./svg";

/** A drawing's data, read when it is first drawn. */
class Ink {
  private read: Drawing | null | undefined;
  constructor(readonly data: string) {}
  /** Null when this version of the app cannot read it. */
  get drawing(): Drawing | null {
    if (this.read === undefined) this.read = parseInk(this.data);
    return this.read;
  }
  /** How high it will be, in units of its page. A guess until it has been read: reading every drawing would slow opening a note. */
  get height(): number {
    if (this.read === undefined) return Math.min(4000, 60 + this.data.length / 85);
    return this.read ? inkView(this.read).height : 48;
  }
}

/** A drawing in the note. */
export interface InkRange {
  /** Start of the opening fence, and end of the closing one. */
  from: number;
  to: number;
  dataFrom: number;
  dataTo: number;
  data: string;
  ink: Ink;
}

/** What happens outside the text when a drawing is tapped. Without it, drawings are only shown. */
export interface InkActions {
  edit(range: InkRange): void;
  toText(range: InkRange): void;
}
export const inkActions = Facet.define<InkActions, InkActions | null>({ combine: (values) => values[0] ?? null });

/**
 * The parser keeps the tree of a block that did not change, so the tree stands for the text it was read from. Without
 * this every keystroke would copy the data of every drawing in the note.
 */
const known = new WeakMap<Tree, Ink>();

/** The drawing that a top-level syntax node is, or null for any other node. */
export function inkAt(state: EditorState, ref: SyntaxNodeRef): InkRange | null {
  if (ref.name !== "FencedCode") return null;
  const { doc } = state;
  const { node } = ref;
  const info = node.getChild("CodeInfo");
  if (!info || info.to - info.from !== INK_INFO.length || doc.sliceString(info.from, info.to) !== INK_INFO) return null;
  const open = doc.lineAt(node.from);
  const close = doc.lineAt(node.to);
  // Without a closing fence it is code that is still being typed.
  if (close.number - open.number < 2 || node.lastChild?.name !== "CodeMark") return null;
  const dataFrom = open.to + 1;
  const dataTo = close.from - 1;
  let ink = node.tree ? known.get(node.tree) : undefined;
  if (!ink) {
    ink = new Ink(doc.sliceString(dataFrom, dataTo));
    if (node.tree) known.set(node.tree, ink);
  }
  return { from: open.from, to: close.to, dataFrom, dataTo, data: ink.data, ink };
}

const listed = new WeakMap<Tree, InkRange[]>();

/** Every drawing in the part of the note that has been parsed. */
export function inkBlocks(state: EditorState): InkRange[] {
  const tree = syntaxTree(state);
  let out = listed.get(tree);
  if (!out) {
    const found: InkRange[] = [];
    tree.iterate({
      enter: (node) => {
        if (node.name === "Document") return true;
        const range = inkAt(state, node);
        if (range) found.push(range);
        return false;
      },
    });
    listed.set(tree, (out = found));
  }
  return out;
}

/** For the find bar: a match inside a drawing's data is not a word of the note. */
export function outsideInk(_match: string, state: EditorState, from: number, to: number): boolean {
  return !inkBlocks(state).some((ink) => from < ink.to && to > ink.from);
}

// ---------- The drawing in the formatted view ----------

/** Chooses the drawing that starts at this position, or none. */
export const selectInk = StateEffect.define<number | null>();

const selectedInk = StateField.define<number | null>({
  create: () => null,
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(selectInk)) return effect.value;
    return tr.docChanged || tr.selection ? null : value;
  },
});

/** The start of the drawing the user has chosen. */
export const chosenInk = (state: EditorState): number | null => state.field(selectedInk, false) ?? null;

export class InkWidget extends WidgetType {
  readonly kind = "ink";
  constructor(readonly ink: Ink, readonly chosen: boolean) {
    super();
  }
  eq(other: InkWidget) {
    return other.chosen === this.chosen && other.ink.data === this.ink.data;
  }
  get estimatedHeight() {
    return this.ink.height;
  }
  private rangeOf(view: EditorView, dom: HTMLElement): InkRange | undefined {
    const at = view.posAtDOM(dom);
    return inkBlocks(view.state).find((range) => at >= range.from && at <= range.to);
  }
  toDOM(view: EditorView) {
    const el = document.createElement("div");
    el.className = "pc-ink";
    el.setAttribute("role", "group");
    el.setAttribute("aria-label", "Handwriting");
    const { drawing } = this.ink;
    const face = el.appendChild(document.createElement("div"));
    face.className = drawing ? "pc-ink-face" : "pc-ink-face pc-ink-strange";
    face.append(drawing ? inkSvg(drawing) : "This drawing cannot be shown");
    // The tap must not put the cursor in the text, which would open the keyboard.
    el.addEventListener("mousedown", (event) => event.preventDefault());
    face.addEventListener("click", () => {
      const range = this.rangeOf(view, el);
      if (!range || view.state.readOnly) return;
      view.dispatch({ effects: selectInk.of(chosenInk(view.state) === range.from ? null : range.from) });
    });
    this.showActions(el, view);
    return el;
  }
  updateDOM(el: HTMLElement, view: EditorView, from: this) {
    if (from.ink.data !== this.ink.data) return false;
    this.showActions(el, view);
    return true;
  }
  private showActions(el: HTMLElement, view: EditorView) {
    el.classList.toggle("pc-ink-on", this.chosen);
    el.querySelector(".pc-ink-actions")?.remove();
    if (!this.chosen) return;
    const bar = el.appendChild(document.createElement("div"));
    bar.className = "pc-ink-actions";
    const add = (label: string, run: (range: InkRange) => void) => {
      const button = bar.appendChild(document.createElement("button"));
      button.type = "button";
      button.textContent = label;
      button.addEventListener("click", () => {
        const range = this.rangeOf(view, el);
        if (range) run(range);
      });
    };
    const actions = view.state.facet(inkActions);
    if (actions && this.ink.drawing) {
      add("Edit", (range) => actions.edit(range));
      add("Turn into text", (range) => actions.toText(range));
    }
    add("Delete", (range) => view.dispatch(replaceInk(view.state, range, null)));
  }
  ignoreEvent() {
    return true;
  }
}

/** Marks a change that is meant to rewrite a drawing. */
const rewrites = Annotation.define<boolean>();

/**
 * Keeps drawings whole while the note around them is edited. The fences are not on screen, so nobody would see that a
 * letter typed against one, or a line break deleted beside it, had turned the drawing into code.
 */
const guard = EditorState.transactionFilter.of((tr) => {
  const blocks = inkBlocks(tr.startState);
  if (!blocks.length) return tr;

  if (tr.docChanged) {
    if (tr.annotation(rewrites) || tr.isUserEvent("undo") || tr.isUserEvent("redo")) return tr;
    const breaks: ChangeSpec[] = [];
    for (const { from, to } of blocks) {
      let cut = false;
      let gone = false;
      tr.changes.iterChangedRanges((a, b) => {
        if (a <= from && b >= to) gone = true;
        else if (a < to && b > from) cut = true;
      }, true);
      if (gone) continue;
      if (cut) return [];
      const start = tr.changes.mapPos(from, 1);
      const end = tr.changes.mapPos(to, -1);
      if (start > 0 && tr.newDoc.sliceString(start - 1, start) !== "\n") breaks.push({ from: start, insert: "\n" });
      if (end < tr.newDoc.length && tr.newDoc.sliceString(end, end + 1) !== "\n") breaks.push({ from: end, insert: "\n" });
    }
    return breaks.length ? [tr, { changes: breaks, sequential: true }] : tr;
  }

  // The cursor goes from the line above a drawing to the line below it, and back. Against a fence it would be out of sight.
  const next = tr.selection?.main;
  if (!next?.empty) return tr;
  const at = blocks.find((ink) => next.head === ink.from || next.head === ink.to);
  if (!at) return tr;
  const { doc, selection } = tr.startState;
  const above = at.from > 0 ? at.from - 1 : null;
  const below = at.to < doc.length ? at.to + 1 : null;
  const was = selection.main.head;
  const down = above !== null && was <= above && was >= doc.lineAt(above).from;
  const up = below !== null && was >= below && was <= doc.lineAt(below).to;
  const spot = down || (!up && next.head === at.to) ? below ?? above : above ?? below;
  return spot === null ? tr : [tr, { selection: EditorSelection.cursor(spot) }];
});

/** Backspace below a drawing, or Delete above it, chooses the drawing. The same key again removes it. */
function removeInk(forward: boolean) {
  return (view: EditorView): boolean => {
    const { state } = view;
    if (state.readOnly) return false;
    const blocks = inkBlocks(state);
    const chosen = chosenInk(state);
    const held = chosen === null ? undefined : blocks.find((ink) => ink.from === chosen);
    if (held) {
      view.dispatch(replaceInk(state, held, null));
      return true;
    }
    const { empty, head } = state.selection.main;
    if (!empty) return false;
    const next = blocks.find((ink) => (forward ? head === ink.from - 1 || head === ink.from : head === ink.to + 1 || head === ink.to));
    if (!next) return false;
    view.dispatch({ effects: selectInk.of(next.from) });
    return true;
  };
}

/** Handwriting in the formatted view. The drawings themselves come from the block preview (blocks.ts). */
export function inkEditing(): Extension {
  return [
    selectedInk,
    guard,
    Prec.highest(keymap.of([{ key: "Backspace", run: removeInk(false) }, { key: "Delete", run: removeInk(true) }])),
    EditorView.domEventHandlers({
      pointerdown: (_event, view) => {
        if (chosenInk(view.state) !== null) view.dispatch({ effects: selectInk.of(null) });
        return false;
      },
    }),
  ];
}

// ---------- The source view ----------

const unfoldInk = StateEffect.define<number>();

class FoldWidget extends WidgetType {
  readonly kind = "fold";
  constructor(readonly kilobytes: number) {
    super();
  }
  eq(other: FoldWidget) {
    return other.kilobytes === this.kilobytes;
  }
  toDOM(view: EditorView) {
    const el = document.createElement("span");
    el.className = "pc-ink-fold";
    el.setAttribute("role", "button");
    el.textContent = `Handwriting, ${this.kilobytes} KB`;
    el.addEventListener("mousedown", (event) => event.preventDefault());
    el.addEventListener("click", () => view.dispatch({ effects: unfoldInk.of(view.posAtDOM(el)) }));
    return el;
  }
  ignoreEvent() {
    return true;
  }
}

interface Folds {
  open: number[];
  set: DecorationSet;
}

function folds(state: EditorState, open: number[]): Folds {
  const out: Range<Decoration>[] = [];
  for (const { dataFrom, dataTo, data } of inkBlocks(state)) {
    // Something short, or written by hand, is shown as it is.
    if (!/^v\d+ /.test(data) || data.length < 100 || data.includes("\n") || open.includes(dataFrom)) continue;
    out.push(Decoration.replace({ kind: "fold", widget: new FoldWidget(Math.max(1, Math.round(data.length / 1024))) }).range(dataFrom, dataTo));
  }
  return { open, set: Decoration.set(out) };
}

const foldField = StateField.define<Folds>({
  create: (state) => folds(state, []),
  update(value, tr) {
    let open = tr.docChanged ? value.open.map((at) => tr.changes.mapPos(at, -1)) : value.open;
    for (const effect of tr.effects) if (effect.is(unfoldInk)) open = [...open, effect.value];
    if (open === value.open && !tr.docChanged && syntaxTree(tr.startState) === syntaxTree(tr.state)) return value;
    return folds(tr.state, open);
  },
  provide: (field) => [EditorView.decorations.from(field, (value) => value.set), EditorView.atomicRanges.of((view) => view.state.field(field).set)],
});

/** In the source view the data of a drawing is one short line until it is tapped. */
export function inkFold(): Extension {
  return foldField;
}

// ---------- Changes to the note ----------

const blank = (text: string) => text.trim() === "";

/** What has to stand between a block that ends at `end` and the text after it, so that an empty line does. */
function gapAfter(state: EditorState, end: number): string {
  if (end >= state.doc.length) return "\n";
  const next = state.doc.lineAt(end + 1);
  return blank(next.text) ? "" : "\n";
}

/** The top-level block that the cursor's line belongs to, as whole lines. Null on an empty line between blocks. */
function blockAtCursor(state: EditorState): { from: number; to: number; endless: boolean } | null {
  const { doc } = state;
  const line = doc.lineAt(state.selection.main.head);
  const tree = ensureSyntaxTree(state, line.to, 200) ?? syntaxTree(state);
  let found: { from: number; to: number; endless: boolean } | null = null;
  tree.iterate({
    from: line.from,
    to: line.to,
    enter: (node) => {
      if (node.name === "Document") return true;
      // A Frontmatter node ends after the line break of its closing "---".
      const last = doc.lineAt(node.name === "Frontmatter" ? Math.max(node.from, node.to - 1) : node.to);
      if (node.from > line.to || last.to < line.from) return false;
      const fences = node.name === "FencedCode" ? node.node.getChildren("CodeMark").length : 2;
      const endless = node.to >= doc.length && (fences < 2 || /^(HTML|Comment|ProcessingInstruction)Block$/.test(node.name));
      found = { from: doc.lineAt(node.from).from, to: last.to, endless };
      return false;
    },
  });
  return found;
}

/** Puts a new drawing after the block the cursor is in, or in the place of the empty line it is on. */
export function insertInk(state: EditorState, drawing: Drawing): TransactionSpec {
  const { doc } = state;
  const text = inkBlock(drawing);
  const block = blockAtCursor(state);
  let from: number;
  let to: number;
  let before: string;
  let after: string;
  if (block && !block.endless) {
    from = to = block.to;
    before = "\n\n";
    after = gapAfter(state, to);
  } else if (block) {
    // Code that was never closed goes on to the end of the note, and would take the drawing with it.
    from = to = block.from;
    before = from > 0 && !blank(doc.lineAt(from - 1).text) ? "\n" : "";
    after = "\n\n";
  } else {
    const line = doc.lineAt(state.selection.main.head);
    from = line.from;
    to = line.to;
    before = from > 0 && !blank(doc.lineAt(from - 1).text) ? "\n" : "";
    after = gapAfter(state, to);
  }
  const start = from + before.length;
  return {
    changes: { from, to, insert: before + text + after },
    selection: { anchor: start + text.length + 1 },
    effects: EditorView.scrollIntoView(start, { y: "nearest", yMargin: 40 }),
    annotations: [rewrites.of(true), isolateHistory.of("full")],
    userEvent: "input.ink",
  };
}

/** Changes a drawing, or takes it out of the note together with the empty line it leaves. */
export function replaceInk(state: EditorState, range: InkRange, drawing: Drawing | null): TransactionSpec {
  const { doc } = state;
  const annotations = [rewrites.of(true), isolateHistory.of("full")];
  if (drawing) return { changes: { from: range.dataFrom, to: range.dataTo, insert: inkData(drawing) }, annotations, userEvent: "input.ink" };
  let to = Math.min(doc.length, range.to + 1);
  const above = range.from === 0 || blank(doc.lineAt(range.from - 1).text);
  if (above && to < doc.length && blank(doc.lineAt(to).text)) to = Math.min(doc.length, doc.lineAt(to).to + 1);
  return { changes: { from: range.from, to }, selection: { anchor: range.from }, annotations, userEvent: "delete.ink" };
}

/** Puts text under a drawing as a paragraph of its own. */
export function insertInkText(state: EditorState, range: InkRange, text: string): TransactionSpec {
  const after = range.to < state.doc.length ? gapAfter(state, range.to) : "";
  const end = range.to + 2 + text.length;
  return {
    changes: { from: range.to, insert: "\n\n" + text + after },
    selection: { anchor: end },
    effects: EditorView.scrollIntoView(end, { y: "nearest", yMargin: 40 }),
    annotations: [rewrites.of(true), isolateHistory.of("full")],
    userEvent: "input.ink",
  };
}

/** The change that Done makes: a new drawing, a changed one, or, with nothing on the page, none. Null when nothing changes. */
export function inkChange(state: EditorState, range: InkRange | null, drawing: Drawing | null): TransactionSpec | null {
  if (range) return drawing && inkData(drawing) === range.data ? null : replaceInk(state, range, drawing);
  return drawing ? insertInk(state, drawing) : null;
}

/** The whole note as it would be after that change. The note itself stays as it is. */
export function composeInk(state: EditorState, range: InkRange | null, drawing: Drawing | null): string {
  const change = inkChange(state, range, drawing);
  return (change?.changes ? state.changes(change.changes).apply(state.doc) : state.doc).toString();
}
