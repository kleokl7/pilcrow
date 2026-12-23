import { Annotation, Compartment, EditorSelection, EditorState, type Extension, Prec } from "@codemirror/state";
import { EditorView, drawSelection, keymap, placeholder } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { HighlightStyle, type LanguageSupport, forceParsing, syntaxHighlighting } from "@codemirror/language";
import { html } from "@codemirror/lang-html";
import { deleteMarkupBackward, markdown, markdownLanguage as gfm } from "@codemirror/lang-markdown";
import { xml } from "@codemirror/lang-xml";
import { yamlFrontmatter } from "@codemirror/lang-yaml";
import { searchKeymap } from "@codemirror/search";
import { tags as t } from "@lezer/highlight";
import { blockPreview } from "./blocks";
import { continueList, deleteHiddenMarkBackward, indentItem, insertLink, outdentItem, toggleBold, toggleCode, toggleItalic, toggleStrike } from "./commands";
import { findBar, openFind } from "./find";
import { livePreview } from "./inline";
import { lineNumbers } from "./lines";
import { type InkActions, inkActions, inkEditing, inkFold } from "../ink/block";
import { INK_INFO } from "../ink/format";
import { type MarksMode, focusTracking } from "./reveal";
import { Wikilink } from "./wikilink";

export type ViewMode = "formatted" | "source";

/** What a note is. Markdown is edited formatted or as source; the others are shown by their own view, and edited as source. */
export type DocKind = "markdown" | "html" | "svg" | "csv";

export interface PilcrowEditor {
  view: EditorView;
  setMode(mode: ViewMode): void;
  getMode(): ViewMode;
  setLineNumbers(on: boolean): void;
  getLineNumbers(): boolean;
  setDoc(text: string): void;
  getText(): string;
  /** Where the user is: the cursor, and the first line on screen, both as offsets into the text. */
  getPosition(): { cursor: number; top: number };
  /** Reports a change that is still waiting, now. Call before anything that ends or replaces the note. */
  flush(): void;
  focus(): void;
  destroy(): void;
}

export interface EditorOptions {
  parent: HTMLElement;
  doc: string;
  mode: ViewMode;
  /** Markdown when left out. Any other kind is always shown as source. */
  kind?: DocKind;
  /** Numbers in the left margin. Off when left out. */
  lineNumbers?: boolean;
  readOnly: boolean;
  /** Where the user was when the note was last on screen (see getPosition). The top of the note when left out. */
  cursor?: number;
  top?: number;
  onChange: (text: string) => void;
  onOpenUrl: (url: string) => void;
  /** What Edit and Turn into text on a drawing do. */
  ink?: InkActions;
}

/** "hide" is the design. "dim" is the fallback if a phone keyboard misbehaves next to hidden marks (spec, Risk 2). */
export const MARKS_MODE: MarksMode = "hide";

/** The longest a change waits before it is reported. Not a pause: it counts from the first unreported keystroke. */
export const CHANGE_DEBOUNCE_MS = 250;

/** The longest that opening a note with drawings waits for all of them to be found. The rest is found a moment later. */
const INK_PARSE_MS = 250;

/** GitHub-flavoured Markdown, with YAML frontmatter and [[wikilinks]]. */
export function markdownLanguage(): LanguageSupport {
  // addKeymap: false — the package's own Enter binding outranks ours and keeps empty list items; setup.ts binds the keys.
  return yamlFrontmatter({ content: markdown({ base: gfm, extensions: [Wikilink], completeHTMLTags: false, addKeymap: false }) });
}

export const modeCompartment = new Compartment();
const linesCompartment = new Compartment();

/** Marks a transaction that replaces the document from outside (not typed by the user). */
const external = Annotation.define<boolean>();

const sourceHighlight = HighlightStyle.define([
  { tag: [t.processingInstruction, t.atom, t.contentSeparator, t.url, t.labelName], class: "pc-tok-mark" },
  { tag: [t.heading1, t.heading2, t.heading3, t.heading4, t.heading5, t.heading6], class: "pc-tok-heading" },
  { tag: t.strong, class: "pc-tok-strong" },
  { tag: t.emphasis, class: "pc-tok-em" },
  { tag: [t.meta, t.propertyName, t.definition(t.propertyName)], class: "pc-tok-dim" },
]);

function sourceMode(): Extension {
  return [EditorView.editorAttributes.of({ class: "pc-source" }), syntaxHighlighting(sourceHighlight), inkFold()];
}

const codeHighlight = HighlightStyle.define([
  { tag: [t.tagName, t.angleBracket], class: "pc-tok-tag" },
  { tag: [t.attributeName, t.propertyName], class: "pc-tok-attr" },
  { tag: [t.attributeValue, t.string], class: "pc-tok-string" },
  { tag: [t.comment, t.blockComment, t.lineComment], class: "pc-tok-comment" },
  { tag: [t.keyword, t.controlKeyword, t.definitionKeyword, t.moduleKeyword, t.operatorKeyword], class: "pc-tok-keyword" },
  { tag: [t.number, t.bool, t.null, t.atom, t.processingInstruction, t.documentMeta], class: "pc-tok-dim" },
]);

/** HTML, SVG and CSV: the text as stored, in the source view's type, coloured by its own language. */
function codeMode(): Extension {
  return [EditorView.editorAttributes.of({ class: "pc-source pc-code" }), syntaxHighlighting(codeHighlight)];
}

function language(kind: DocKind): Extension {
  if (kind === "html") return html();
  if (kind === "svg") return xml();
  if (kind === "csv") return [];
  return markdownLanguage();
}

function formattedMode(opts: EditorOptions): Extension {
  return [
    EditorView.editorAttributes.of({ class: MARKS_MODE === "dim" ? "pc-formatted pc-dim" : "pc-formatted" }),
    focusTracking,
    livePreview({ marks: MARKS_MODE, onOpenUrl: opts.onOpenUrl }),
    blockPreview({ marks: MARKS_MODE }),
    inkEditing(),
    opts.ink ? inkActions.of(opts.ink) : [],
    // Only where marks are hidden: in Source view Backspace must delete one character.
    MARKS_MODE === "hide" ? Prec.high(keymap.of([{ key: "Backspace", run: deleteHiddenMarkBackward }])) : [],
  ];
}

export function createEditor(opts: EditorOptions): PilcrowEditor {
  const kind = opts.kind ?? "markdown";
  let mode: ViewMode = kind === "markdown" ? opts.mode : "source";
  let numbered = opts.lineNumbers ?? false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const report = () => {
    timer = null;
    opts.onChange(view.state.doc.toString());
  };
  const flush = () => {
    if (timer !== null) {
      clearTimeout(timer);
      report();
    }
  };

  const modeExtension = (m: ViewMode) => (kind !== "markdown" ? codeMode() : m === "source" ? sourceMode() : formattedMode(opts));
  // Enter continues a list and Backspace removes list marks: only in Markdown. So are the keys of a hardware keyboard.
  const markdownKeys = kind === "markdown"
    ? [
      { key: "Enter", run: continueList },
      { key: "Backspace", run: deleteMarkupBackward },
      { key: "Mod-b", run: toggleBold },
      { key: "Mod-i", run: toggleItalic },
      { key: "Mod-e", run: toggleCode },
      { key: "Mod-k", run: insertLink },
      { key: "Mod-Shift-x", run: toggleStrike },
      { key: "Tab", run: indentItem, shift: outdentItem },
    ]
    : [];

  const start = EditorState.create({
    doc: opts.doc,
    extensions: [
      history(),
      drawSelection(),
      EditorView.lineWrapping,
      !opts.readOnly ? placeholder(kind === "markdown" ? "Start writing…" : "Enter source…") : [],
      EditorView.contentAttributes.of({ "aria-label": kind === "markdown" ? "Note text" : "Source text" }),
      language(kind),
      findBar(),
      keymap.of([
        ...markdownKeys,
        { key: "Mod-f", run: openFind, scope: "editor search-panel" },
        ...defaultKeymap,
        ...historyKeymap,
        ...searchKeymap,
      ]),
      EditorState.readOnly.of(opts.readOnly),
      EditorView.editable.of(!opts.readOnly),
      modeCompartment.of(modeExtension(mode)),
      linesCompartment.of(numbered ? lineNumbers() : []),
      EditorView.updateListener.of((update) => {
        if (!update.docChanged) return;
        if (update.transactions.every((tr) => tr.annotation(external))) return;
        // Not restarted by later keystrokes: during steady typing the text still leaves every 250 ms.
        if (timer === null) timer = setTimeout(report, CHANGE_DEBOUNCE_MS);
      }),
    ],
  });

  /**
   * A position that was noted in an earlier version of the file. It stays inside the text, and never between the
   * two halves of one character (an emoji), where typing would break that character.
   */
  const within = (pos: number | undefined) => {
    const at = Math.max(0, Math.min(pos ?? 0, start.doc.length));
    const around = at > 0 ? start.sliceDoc(at - 1, at + 1) : "";
    return /^[\uD800-\uDBFF][\uDC00-\uDFFF]$/.test(around) ? at - 1 : at;
  };

  const view = new EditorView({
    parent: opts.parent,
    scrollTo: within(opts.top) > 0 ? EditorView.scrollIntoView(within(opts.top), { y: "start", yMargin: 0 }) : undefined,
    state: start.update({ selection: EditorSelection.cursor(within(opts.cursor)) }).state,
  });
  // A note is parsed a piece at a time while it is on screen. The data of a drawing is long, and until its block has been
  // parsed to the end it would show as code.
  if (kind === "markdown" && opts.doc.includes("```" + INK_INFO)) forceParsing(view, view.state.doc.length, INK_PARSE_MS);

  return {
    view,
    setMode(next) {
      if (next === mode || kind !== "markdown") return;
      mode = next;
      view.dispatch({ effects: modeCompartment.reconfigure(modeExtension(next)) });
    },
    getMode: () => mode,
    setLineNumbers(on) {
      if (on === numbered) return;
      numbered = on;
      view.dispatch({ effects: linesCompartment.reconfigure(on ? lineNumbers() : []) });
    },
    getLineNumbers: () => numbered,
    setDoc(text) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
        selection: { anchor: 0 },
        annotations: external.of(true),
      });
    },
    getText: () => view.state.doc.toString(),
    getPosition: () => ({ cursor: view.state.selection.main.head, top: view.lineBlockAtHeight(view.scrollDOM.scrollTop).from }),
    flush,
    focus: () => view.focus(),
    destroy() {
      flush();
      view.destroy();
    },
  };
}
