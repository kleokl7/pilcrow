import type { SaveStateName } from "../bridge";
import { closeFind, openFind } from "../editor/find";
import { type DocKind, type PilcrowEditor, type ViewMode, createEditor } from "../editor/setup";
import { type InkRange, composeInk, inkBlocks, inkChange, insertInkText } from "../ink/block";
import { type WritingPage, createWritingPage } from "../ink/page";
import { renderCsv } from "../views/csv";
import { type PageView, createPageView } from "../views/page";
import { renderSvg } from "../views/svg";
import { ICON_BACK, PILCROW, dayAndTime, displayName, h, svg } from "./dom";
import { iconButton } from "./icons";
import { createToolbar } from "./toolbar";

export interface EditorScreenOptions {
  name: string;
  kind: DocKind;
  /** Where the file lives: "Drive", "This phone", or "" when unknown. */
  place: string;
  text: string;
  /** Where the user left the note (see PilcrowEditor.getPosition). */
  cursor: number;
  top: number;
  mode: ViewMode;
  lineNumbers: boolean;
  readOnly: boolean;
  notice: string | null;
  draftOfferAt: number | null;
  onBack(): void;
  onMenu(): void;
  onOutline(): void;
  /** Markdown only: the view the user chose, to remember. */
  onMode(mode: ViewMode): void;
  onChange(text: string): void;
  onPosition(cursor: number, top: number): void;
  onRetry(): void;
  onDraftAnswer(restore: boolean): void;
  onOpenUrl(url: string): void;
  /** The thickness of the pen for handwriting that was chosen last. */
  pen: number;
  onPen(pen: number): void;
  /** Asks whether handwriting that is not in the note yet may be thrown away. */
  onAskDiscard(discard: () => void): void;
  /** "Turn into text" on a drawing. The text comes to addInkText. */
  onInkToText(range: InkRange): void;
  /** A short message to the user. */
  onSay(message: string): void;
  /** HTML only: asks native to serve this page. The answer comes to showPage with the same ref. */
  onPreparePage(ref: string, html: string): void;
}

export interface EditorScreen {
  el: HTMLElement;
  editor: PilcrowEditor;
  setSaveState(state: SaveStateName): void;
  toggleMode(): void;
  /** What the menu calls the other view: "Show Markdown source", "Show table"… */
  otherViewLabel(): string;
  /** Native has the page for `ref` ready at `url`. */
  showPage(ref: string, url: string, scripts: boolean): void;
  /** Sends a change that is still waiting. */
  flushChanges(): void;
  /** Says where the user is in the note, so that it opens there next time. */
  reportPosition(): void;
  find(): void;
  /** The back button on the writing page: closes its row of choices, or puts the drawing in the note. False when it was not open. */
  backFromWriting(): boolean;
  /** Puts what a drawing says under it, unless the drawing was changed or deleted since it was read. */
  addInkText(range: InkRange, text: string): void;
  /** Closes the find bar. False when it was not open. */
  closeFind(): boolean;
  destroy(): void;
}

/** "Saved to Drive", "Saved on this phone", or plain "Saved" when the place has no name. */
function savedText(place: string): string {
  if (!place) return "Saved";
  return place === "This phone" ? "Saved on this phone" : `Saved to ${place}`;
}

const STATE_TEXT: Record<Exclude<SaveStateName, "saved">, string> = {
  saving: "Saving…",
  failed: "Not saved. Tap to retry",
  conflict: "Not saved",
};

/** A file over 5 MB opens read-only (TextCodec.MAX_BYTES), so handwriting stops well before that. */
const INK_ROOM = 4.5 * 1024 * 1024;
const NOTE_FULL = "This note is almost full. Start a new note for more handwriting.";
/** The width of a page where the screen's is not known. */
const PAGE_WIDTH = 384;

const VIEW_NAME: Record<Exclude<DocKind, "markdown">, string> = { html: "page", svg: "picture", csv: "table" };

export function renderEditorScreen(opts: EditorScreenOptions): EditorScreen {
  const markdown = opts.kind === "markdown";
  const back = h("button", { type: "button", class: "pc-iconbtn", "aria-label": "Back" }, svg(ICON_BACK));
  back.addEventListener("click", opts.onBack);

  const state = h("button", { type: "button", class: "pc-state" }, opts.readOnly ? "Read-only" : savedText(opts.place));
  state.setAttribute("aria-live", "polite");
  state.disabled = true;
  let saveState: SaveStateName = "saved";
  state.addEventListener("click", () => {
    if (saveState === "failed") opts.onRetry();
  });

  // Markdown starts in the view the user chose last. Other files start in their own view: page, picture or table.
  let viewing = !markdown;
  const pressed = () => String(markdown ? opts.mode === "source" : !viewing);
  const marks = h("button", { type: "button", class: "pc-marks", "aria-label": markdown ? "Show Markdown source" : "Show source", "aria-pressed": pressed() }, svg(PILCROW));
  // As on the bar below: the tap must not take the focus out of the text, which would close the keyboard.
  marks.addEventListener("pointerdown", (event) => event.preventDefault());
  const more = iconButton("More", "more", opts.onMenu);

  const host = h("div", { class: "pc-editor-host" });
  const el = h("div", { class: "pc-screen pc-editor-screen" + (markdown ? "" : " pc-wide") },
    h("header", { class: "pc-appbar" }, back, h("div", { class: "pc-title" }, h("div", { class: "pc-name" }, displayName(opts.name)), state),
      markdown ? iconButton("Note outline", "outline", opts.onOutline) : null, marks, more),
  );

  if (opts.notice) el.append(h("div", { class: "pc-noticebar" }, opts.notice));

  if (opts.draftOfferAt !== null) {
    const offer = h("div", { class: "pc-offer" }, h("span", {}, `Restore unsaved changes from ${dayAndTime(opts.draftOfferAt)}?`));
    const answer = (label: string, restore: boolean) => {
      const button = h("button", { type: "button", class: restore ? "pc-offer-yes" : "pc-offer-no" }, label);
      button.addEventListener("click", () => {
        offer.remove();
        opts.onDraftAnswer(restore);
      });
      return button;
    };
    offer.append(answer("Discard", false), answer("Restore", true));
    el.append(offer);
  }

  el.append(host);

  const editor = createEditor({
    parent: host,
    doc: opts.text,
    mode: opts.mode,
    kind: opts.kind,
    lineNumbers: opts.lineNumbers,
    readOnly: opts.readOnly,
    cursor: opts.cursor,
    top: opts.top,
    onChange: opts.onChange,
    onOpenUrl: opts.onOpenUrl,
    ink: { edit: (range) => openWriting(range), toText: opts.onInkToText },
  });
  // Lets tests and the WebView inspector reach the editor from the DOM.
  (editor.view.dom as unknown as { pilcrowView: unknown }).pilcrowView = editor.view;

  if (!opts.readOnly) el.append(createToolbar({ editor, formatting: markdown, onHandwriting: () => openWriting(null) }));

  // ---- Writing by hand ----
  let writing: WritingPage | null = null;
  let pen = opts.pen;

  /**
   * Opens the page for a drawing, or for a new one. The note under it does not change until Done, which makes the whole
   * drawing one step of its history. Native gets the note with the strokes in it all the while, as if they were typed,
   * so that drafts and saving cover them.
   */
  const openWriting = (range: InkRange | null) => {
    if (writing || opts.readOnly) return;
    const { view } = editor;
    closeFind(view);
    editor.flush();
    view.contentDOM.blur();
    const { state } = view;
    const text = state.doc.toString();
    const rest = new TextEncoder().encode(text).length - (range?.data.length ?? 0);
    if (!range && rest > INK_ROOM) return opts.onSay(NOTE_FULL);
    let sent = false;
    const under = [...el.children] as HTMLElement[];
    const close = () => {
      writing?.destroy();
      writing?.el.remove();
      writing = null;
      for (const part of under) part.inert = false;
    };
    writing = createWritingPage({
      drawing: range?.ink.drawing ?? null,
      width: view.contentDOM.offsetWidth || PAGE_WIDTH,
      pen,
      onPen(chosen) {
        pen = chosen;
        opts.onPen(chosen);
      },
      room: (size) => rest + size <= INK_ROOM,
      onChange(drawing) {
        sent = true;
        opts.onChange(composeInk(state, range, drawing));
      },
      onDone(drawing) {
        close();
        const change = inkChange(state, range, drawing);
        if (change) {
          view.dispatch(change);
          editor.flush();
        } else if (sent) {
          opts.onChange(text);
        }
      },
      onCancel() {
        close();
        if (sent) opts.onChange(text);
      },
      askDiscard: opts.onAskDiscard,
      onFull: () => opts.onSay(NOTE_FULL),
    });
    for (const part of under) part.inert = true;
    el.append(writing.el);
  };

  // ---- The view of a file that is not Markdown ----
  const view = h("div", { class: "pc-view" });
  let page: PageView | null = null;
  let pageRef = 0;
  if (!markdown) host.append(view);

  const renderView = () => {
    const text = editor.getText();
    if (opts.kind === "html") {
      page = createPageView();
      view.replaceChildren(page.el);
      opts.onPreparePage(`p${++pageRef}`, text);
      return;
    }
    page = null;
    try {
      view.replaceChildren(opts.kind === "svg" ? renderSvg(text) : renderCsv(text, opts.name));
    } catch {
      // A file this view cannot handle must not take the screen down with it: the source still works.
      view.replaceChildren(h("p", { class: "pc-empty" }, "This file could not be shown. The ¶ button shows its source."));
    }
  };

  const setViewing = (on: boolean) => {
    viewing = on;
    el.classList.toggle("pc-viewing", on);
    marks.setAttribute("aria-pressed", pressed());
    if (on) {
      // The view shows what is in the editor, typed changes included; they are on their way to Drive first.
      editor.flush();
      renderView();
    } else {
      page = null;
      view.replaceChildren();
    }
  };
  if (viewing) setViewing(true);

  const toggleMode = () => {
    if (!markdown) return setViewing(!viewing);
    const next: ViewMode = editor.getMode() === "source" ? "formatted" : "source";
    editor.setMode(next);
    opts.mode = next;
    marks.setAttribute("aria-pressed", pressed());
    opts.onMode(next);
  };
  marks.addEventListener("click", toggleMode);

  return {
    el,
    editor,
    setSaveState(next) {
      saveState = next;
      state.disabled = next !== "failed";
      state.dataset.state = next;
      state.textContent = next === "saved" ? savedText(opts.place) : STATE_TEXT[next];
      state.classList.toggle("unsaved", next === "failed" || next === "conflict");
    },
    toggleMode,
    otherViewLabel() {
      if (markdown) return editor.getMode() === "source" ? "Show formatted note" : "Show Markdown source";
      return viewing ? "Show source" : `Show ${VIEW_NAME[opts.kind as keyof typeof VIEW_NAME]}`;
    },
    showPage(ref, url, scripts) {
      if (page && viewing && ref === `p${pageRef}`) page.show(url, scripts);
    },
    flushChanges() {
      if (writing) writing.flush();
      else editor.flush();
    },
    reportPosition() {
      // A page, picture or table hides the text: there is no place in it to report, and the one noted before stays.
      if (viewing) return;
      const { cursor, top } = editor.getPosition();
      opts.onPosition(cursor, top);
    },
    find() {
      // Search works on the text, so the page, picture or table gives way to the source.
      if (viewing) setViewing(false);
      openFind(editor.view);
    },
    backFromWriting() {
      if (!writing) return false;
      writing.back();
      return true;
    },
    addInkText(range, text) {
      // The writing page works on the note as it was when the page opened.
      if (writing) return;
      const { view } = editor;
      const same = inkBlocks(view.state).filter((one) => one.data === range.data);
      if (!same.length) return;
      // Of two equal drawings, the one nearest to where it was.
      const now = same.reduce((best, one) => (Math.abs(one.from - range.from) < Math.abs(best.from - range.from) ? one : best));
      const change = insertInkText(view.state, now, text);
      // Somebody who went on typing meanwhile keeps the cursor and the place on screen.
      view.dispatch(view.hasFocus ? { ...change, selection: undefined, effects: undefined } : change);
      editor.flush();
    },
    closeFind: () => closeFind(editor.view),
    destroy() {
      writing?.flush();
      writing?.destroy();
      editor.destroy();
    },
  };
}
