import { type ChangeSpec, EditorSelection, type EditorState, type Line } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { syntaxTree } from "@codemirror/language";
import { insertNewlineContinueMarkup } from "@codemirror/lang-markdown";
import { insertNewlineAndIndent } from "@codemirror/commands";

type Command = (view: EditorView) => boolean;

const BULLET = /^(\s*)([-*+])[ \t]+/;
const TASK = /^(\s*)([-*+])[ \t]+\[[ xX]\][ \t]+/;
const ORDERED = /^(\s*)(\d+)[.)][ \t]+/;
const HEADING = /^(#{1,6})[ \t]+/;
const LIST_LINE = /^([ \t]*)([-*+]|\d+[.)])[ \t]/;
const QUOTE = /^ {0,3}>[ \t]?/;
const ADDRESS = /^https?:\/\/\S+$/i;

/** Every line the selection touches, once each. */
function selectedLines(state: EditorState): Line[] {
  const lines: Line[] = [];
  const done = new Set<number>();
  for (const range of state.selection.ranges) {
    for (let line = state.doc.lineAt(range.from); ; line = state.doc.line(line.number + 1)) {
      if (!done.has(line.number)) {
        done.add(line.number);
        lines.push(line);
      }
      if (line.to >= range.to || line.number >= state.doc.lines) break;
    }
  }
  return lines;
}

/** The selected lines a heading or list button works on. Empty lines between selected paragraphs stay empty. */
function filledLines(state: EditorState): Line[] {
  const lines = selectedLines(state);
  const filled = lines.filter((line) => line.text.trim());
  return filled.length ? filled : lines;
}

/** Rewrites the start of every given line. `fn` returns the new prefix and how much old prefix it replaces. */
function editLineStarts(view: EditorView, lines: Line[], fn: (text: string) => { remove: number; insert: string } | null): boolean {
  const { state } = view;
  if (state.readOnly) return false;
  const changes: ChangeSpec[] = [];
  for (const line of lines) {
    const edit = fn(line.text);
    if (edit && (edit.remove > 0 || edit.insert)) changes.push({ from: line.from, to: line.from + edit.remove, insert: edit.insert });
  }
  if (!changes.length) return false;
  const set = state.changes(changes);
  // Keep the cursor after the new prefix, never inside it.
  view.dispatch({ changes: set, selection: state.selection.map(set, 1), userEvent: "input.format", scrollIntoView: true });
  return true;
}

/** Paragraph → # → ## → ### → paragraph. */
export const cycleHeading: Command = (view) =>
  editLineStarts(view, filledLines(view.state), (text) => {
    const current = HEADING.exec(text);
    const level = current ? current[1].length : 0;
    const next = level >= 3 ? 0 : level + 1;
    return { remove: current ? current[0].length : 0, insert: next ? "#".repeat(next) + " " : "" };
  });

// The list buttons take the marks away only when every selected line has them. Otherwise they complete the list.

/** Paragraph → task; bullet → task; task → bullet. */
export const toggleTaskItem: Command = (view) => {
  const lines = filledLines(view.state);
  const all = lines.every((line) => TASK.test(line.text));
  return editLineStarts(view, lines, (text) => {
    const task = TASK.exec(text);
    if (task) return all ? { remove: task[0].length, insert: `${task[1]}${task[2]} ` } : null;
    const bullet = BULLET.exec(text);
    if (bullet) return { remove: bullet[0].length, insert: `${bullet[1]}${bullet[2]} [ ] ` };
    const ordered = ORDERED.exec(text);
    const indent = ordered ? ordered[1] : /^\s*/.exec(text)![0];
    return { remove: ordered ? ordered[0].length : indent.length, insert: `${indent}- [ ] ` };
  });
};

/** Paragraph ↔ bullet item. */
export const toggleBullet: Command = (view) => {
  const lines = filledLines(view.state);
  const all = lines.every((line) => BULLET.test(line.text));
  return editLineStarts(view, lines, (text) => {
    const item = TASK.exec(text) ?? BULLET.exec(text);
    if (item) return all ? { remove: item[0].length, insert: item[1] } : null;
    const ordered = ORDERED.exec(text);
    const indent = ordered ? ordered[1] : /^\s*/.exec(text)![0];
    return { remove: ordered ? ordered[0].length : indent.length, insert: `${indent}- ` };
  });
};

/** Paragraph ↔ numbered item. The numbers count up, from the item above when there is one. */
export const toggleNumbered: Command = (view) => {
  const { doc } = view.state;
  const lines = filledLines(view.state);
  const all = lines.every((line) => ORDERED.test(line.text));
  /** The next number at each indentation. */
  const next = new Map<string, number>();
  const above = lines[0].number > 1 ? ORDERED.exec(doc.line(lines[0].number - 1).text) : null;
  if (above) next.set(above[1], Number(above[2]) + 1);
  return editLineStarts(view, lines, (text) => {
    const ordered = ORDERED.exec(text);
    if (ordered) {
      next.set(ordered[1], Number(ordered[2]) + 1);
      return all ? { remove: ordered[0].length, insert: ordered[1] } : null;
    }
    const item = TASK.exec(text) ?? BULLET.exec(text);
    const indent = item ? item[1] : /^\s*/.exec(text)![0];
    const number = next.get(indent) ?? 1;
    next.set(indent, number + 1);
    return { remove: item ? item[0].length : indent.length, insert: `${indent}${number}. ` };
  });
};

/** How far in a line starts, with tab stops every four columns as in Markdown. */
const columns = (lead: string) => [...lead].reduce((n, c) => (c === "\t" ? n + 4 - (n % 4) : n + 1), 0);
/** The search for the item above gives up after this many lines. */
const MAX_LINES_UP = 500;

/** The nearest list item above `line` that starts at `max` columns or less, and whether the list uses tabs. */
function itemAbove(state: EditorState, line: Line, max: number): { lead: string; mark: string; tabs: boolean } | null {
  let tabs = false;
  for (let n = line.number - 1; n >= Math.max(1, line.number - MAX_LINES_UP); n--) {
    const { text } = state.doc.line(n);
    const item = LIST_LINE.exec(text);
    if (!item) {
      // An empty line or the wrapped text of an item belongs to the list. Any other line ends it.
      if (!text.trim() || /^[ \t]/.test(text)) continue;
      return null;
    }
    tabs ||= item[1].includes("\t");
    if (columns(item[1]) <= max) return { lead: item[1], mark: item[2], tabs };
  }
  return null;
}

/** Moves items in, under the item above. That takes as many columns as its mark is wide: two for "- ", three for "1. ". */
export const indentItem: Command = (view) => {
  const { state } = view;
  const lines = selectedLines(state).filter((line) => LIST_LINE.test(line.text));
  if (!lines.length) return false;
  const lead = LIST_LINE.exec(lines[0].text)![1];
  const above = itemAbove(state, lines[0], columns(lead));
  const sibling = above && columns(above.lead) === columns(lead);
  const insert = lead.includes("\t") || above?.tabs ? "\t" : " ".repeat(sibling ? above.mark.length + 1 : 2);
  return editLineStarts(view, lines, () => ({ remove: 0, insert }));
};

/** Moves items out, to the level of the item they are under. */
export const outdentItem: Command = (view) => {
  const { state } = view;
  const lines = selectedLines(state).filter((line) => /^[ \t]/.test(line.text) && LIST_LINE.test(line.text));
  if (!lines.length) return false;
  const lead = LIST_LINE.exec(lines[0].text)![1];
  const parent = itemAbove(state, lines[0], columns(lead) - 1);
  const cut = parent && lead.startsWith(parent.lead) ? lead.length - parent.lead.length : /^( {1,2}|\t)/.exec(lead)![0].length;
  return editLineStarts(view, lines, (text) => ({ remove: Math.min(cut, LIST_LINE.exec(text)![1].length), insert: "" }));
};

/** Paragraphs ↔ quote. Lines that are quotes already stay as they are until all the selected lines are. */
export const toggleQuote: Command = (view) => {
  // Empty lines too: a quote of two paragraphs is one quote only when the line between them is quoted.
  const lines = selectedLines(view.state);
  const allQuoted = lines.every((line) => QUOTE.test(line.text));
  return editLineStarts(view, lines, (text) => {
    const quote = QUOTE.exec(text);
    if (allQuoted) return { remove: quote![0].length, insert: "" };
    return quote ? null : { remove: 0, insert: "> " };
  });
};

/** What starts a list item, heading or quote. It stays in front of marks for words. */
const LINE_START = /^(?:\s*(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?|#{1,6}[ \t]+| {0,3}>[ \t]?)+/;
/** Where asterisks are only asterisks. */
const LITERAL = new Set(["FencedCode", "CodeBlock", "HorizontalRule", "Frontmatter"]);

interface Stretch { from: number; to: number }
/** Marked words with the marks at both ends. */
interface Marked extends Stretch { open: Stretch; close: Stretch }

/** The parts of the selection that can carry a mark: one for each line, without the spaces at its ends. */
function pieces(state: EditorState): Stretch[] {
  const { from, to } = state.selection.main;
  return selectedLines(state).flatMap((line) => {
    const start = Math.max(from, line.from + (LINE_START.exec(line.text)?.[0].length ?? 0));
    const text = state.sliceDoc(start, Math.min(to, line.to));
    if (start >= to || !text.trim()) return [];
    const at = start + text.indexOf(text.trim());
    for (let node: ReturnType<typeof syntaxTree>["topNode"] | null = syntaxTree(state).resolveInner(at, 1); node; node = node.parent) {
      if (LITERAL.has(node.name)) return [];
    }
    return [{ from: at, to: at + text.trim().length }];
  });
}

/** The stretches of that kind which the piece touches. */
function markedIn(state: EditorState, piece: Stretch, nodeName: string): Marked[] {
  const found: Marked[] = [];
  syntaxTree(state).iterate({
    ...piece,
    enter: ({ name, node, from, to }) => {
      const open = node.firstChild;
      const close = node.lastChild;
      if (name === nodeName && open && close && open.from < close.from) found.push({ from, to, open, close });
    },
  });
  return found;
}

/** The marked stretch the piece lies in, the innermost if there are more. Marks at the ends of the piece do not count. */
function around(state: EditorState, piece: Stretch, marked: Marked[]): Marked | undefined {
  const text = state.sliceDoc(piece.from, piece.to);
  const from = piece.from + /^[*_~`]*/.exec(text)![0].length;
  const to = piece.to - /[*_~`]*$/.exec(text)![0].length;
  return from < to ? marked.filter((m) => m.from <= from && m.to >= to).pop() : undefined;
}

/**
 * Marks the selection, or takes the marks off when all of it is marked. Markdown pairs marks only within a paragraph
 * or list item, and not next to a space, so every line gets a pair of its own.
 */
function toggleMarks(view: EditorView, mark: string, nodeName: string): boolean {
  const { state } = view;
  const parts = pieces(state).map((piece) => {
    const marked = markedIn(state, piece, nodeName);
    return { piece, marked, on: around(state, piece, marked) };
  });
  if (!parts.length) return false;
  const drop = new Map<number, Stretch>();
  const unmark = ({ open, close }: Marked) => [open, close].forEach(({ from, to }) => drop.set(from, { from, to }));

  if (parts.every(({ on }) => on)) {
    parts.forEach(({ on }) => unmark(on!));
    const changes = state.changes([...drop.values()]);
    const selection = EditorSelection.single(changes.mapPos(parts[0].piece.from), changes.mapPos(parts[parts.length - 1].piece.to));
    view.dispatch({ changes, selection, userEvent: "input.format" });
    return true;
  }

  // Marked words that the selection holds or cuts through become part of the new stretch: their own marks go.
  const stretches: Stretch[] = [];
  for (const { piece, marked, on } of parts) {
    if (on) continue;
    marked.forEach(unmark);
    const from = Math.min(piece.from, ...marked.map((m) => m.from));
    const to = Math.max(piece.to, ...marked.map((m) => m.to));
    const last = stretches[stretches.length - 1];
    if (last && from < last.to) last.to = Math.max(last.to, to);
    else stretches.push({ from, to });
  }
  const changes = state.changes([
    ...stretches.flatMap(({ from, to }) => [{ from, insert: mark }, { from: to, insert: mark }]),
    ...drop.values(),
  ]);
  // The words are selected, not the marks at the two ends.
  const first = parts[0].on;
  const last = parts[parts.length - 1].on;
  const start = first ? first.open.to : stretches[0].from + mark.length;
  const end = last ? last.close.from : stretches[stretches.length - 1].to - mark.length;
  const shift = changes.newLength - changes.length;
  view.dispatch({ changes, selection: EditorSelection.single(start, end + shift), userEvent: "input.format" });
  return true;
}

function toggleInline(mark: string, nodeName: string): Command {
  return (view) => {
    const { state } = view;
    if (state.readOnly) return false;
    const range = state.selection.main;
    const n = mark.length;

    if (!range.empty) return toggleMarks(view, mark, nodeName);

    // Empty selection inside an existing span: remove its marks.
    for (const side of [-1, 1] as const) {
      for (let node: ReturnType<typeof syntaxTree>["topNode"] | null = syntaxTree(state).resolveInner(range.head, side); node; node = node.parent) {
        if (node.name !== nodeName) continue;
        const first = node.firstChild;
        const last = node.lastChild;
        if (!first || !last || first === last) break;
        const set = state.changes([{ from: first.from, to: first.to }, { from: last.from, to: last.to }]);
        view.dispatch({ changes: set, selection: state.selection.map(set), userEvent: "input.format" });
        return true;
      }
    }

    view.dispatch({
      changes: { from: range.head, insert: mark + mark },
      selection: EditorSelection.cursor(range.head + n),
      userEvent: "input.format",
    });
    return true;
  };
}

export const toggleBold = toggleInline("**", "StrongEmphasis");
export const toggleItalic = toggleInline("*", "Emphasis");
export const toggleCode = toggleInline("`", "InlineCode");
export const toggleStrike = toggleInline("~~", "Strikethrough");

/**
 * Makes a link of the selection and puts the cursor on the half that is still missing: the address when words
 * were selected, the words when an address was, and the words when nothing was.
 */
export const insertLink: Command = (view) => {
  const { state } = view;
  if (state.readOnly) return false;
  const range = state.selection.main;
  const selected = state.sliceDoc(range.from, range.to);
  const address = ADDRESS.test(selected);
  const wordsMissing = address || !selected;
  view.dispatch({
    changes: { from: range.from, to: range.to, insert: address ? `[](${selected})` : `[${selected}]()` },
    selection: EditorSelection.cursor(range.from + (wordsMissing ? 1 : selected.length + 3)),
    userEvent: "input.format",
    scrollIntoView: true,
  });
  return true;
};

/**
 * In the Formatted view a heading or quote mark is hidden, so Backspace at the first visible character
 * removes the mark and leaves a paragraph.
 */
export const deleteHiddenMarkBackward: Command = (view) => {
  const { state } = view;
  const range = state.selection.main;
  if (!range.empty || state.readOnly) return false;
  const line = state.doc.lineAt(range.head);
  const mark = /^(#{1,6}[ \t]+|>[ \t]?)/.exec(line.text);
  if (!mark || range.head !== line.from + mark[0].length) return false;
  view.dispatch({ changes: { from: line.from, to: range.head }, userEvent: "delete.backward" });
  return true;
};

const EMPTY_ITEM = /^\s*([-*+]|\d+[.)])[ \t]+(\[[ xX]\][ \t]*)?$/;

/** Enter: an empty list item ends the list; inside an item it starts the next one; elsewhere it is a line break. */
export const continueList: Command = (view) => {
  const { state } = view;
  const range = state.selection.main;
  if (range.empty && !state.readOnly) {
    const line = state.doc.lineAt(range.head);
    if (range.head === line.to && EMPTY_ITEM.test(line.text)) {
      view.dispatch({ changes: { from: line.from, to: line.to }, selection: EditorSelection.cursor(line.from), userEvent: "delete.backward" });
      return true;
    }
  }
  return insertNewlineContinueMarkup(view) || insertNewlineAndIndent(view);
};
