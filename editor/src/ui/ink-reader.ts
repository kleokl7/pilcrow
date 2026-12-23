import type { NativeApi, NativeEvent } from "../bridge";
import type { InkRange } from "../ink/block";
import { languageName } from "../ink/languages";
import { inkRequest, readText } from "../ink/text";
import type { EditorScreen } from "./editor-screen";
import { type LanguageSheet, type Sheet, type Sheets, languageSheet } from "./sheets";

const UNAVAILABLE = "This phone cannot turn handwriting into text.";
const NO_DOWNLOAD = "Could not download the language. Check your connection and try again.";
const FAILED = "This drawing could not be turned into text.";
/** After this a drawing counts as not read, and can be tried again. */
const ANSWER_MS = 30_000;

/** A drawing that is to become text, and the screen it is on. */
interface Wanted {
  screen: EditorScreen;
  range: InkRange;
}

/**
 * Turning handwriting into text, on this side of the bridge. It is off until the user agrees on the sheet, and nothing
 * is asked of native before that.
 */
export function createInkReader(opts: {
  native: NativeApi;
  sheets: Sheets;
  /** Shows a message, and returns what takes it away again. */
  toast(message: string): () => void;
  /** The note on screen. */
  screen(): EditorScreen | null;
}) {
  const { native, sheets, toast } = opts;
  let language: string | null = null;
  let open: { sheet: Sheet; view: LanguageSheet; wanted: Wanted | null } | null = null;
  let turningOff = false;
  const asked = new Map<string, Wanted & { end(): void }>();
  let count = 0;

  const choose = (wanted: Wanted | null) => {
    const view = languageSheet(language, {
      start(tag) {
        view.busy();
        native.turnOnInk(tag);
      },
      off() {
        turningOff = true;
        sheet.close();
        native.turnOffInk();
      },
      close: () => sheet.close(),
    });
    const sheet = sheets.open(view.el);
    open = { sheet, view, wanted };
  };

  const read = (wanted: Wanted) => {
    if (!language) return choose(wanted);
    const { drawing } = wanted.range.ink;
    if (!drawing) return;
    for (const one of asked.values()) if (one.screen === wanted.screen && one.range.data === wanted.range.data) return;
    const ref = `ink${++count}`;
    const hide = toast("Reading your handwriting…");
    const timer = setTimeout(() => answer({ type: "inkText", ref, error: "failed" }), ANSWER_MS);
    asked.set(ref, { ...wanted, end: () => (hide(), clearTimeout(timer)) });
    native.recognizeInk(ref, inkRequest(drawing));
  };

  const answer = (event: Extract<NativeEvent, { type: "inkText" }>) => {
    const wanted = asked.get(event.ref);
    if (!wanted) return;
    asked.delete(event.ref);
    wanted.end();
    // Another note took the place of this one meanwhile.
    if (wanted.screen !== opts.screen()) return;
    if (event.error === "off") return choose(wanted);
    if (event.error) return void toast(event.error === "unavailable" ? UNAVAILABLE : FAILED);
    const text = readText(event.lines ?? []);
    if (text) wanted.screen.addInkText(wanted.range, text);
    else toast("No text found in this drawing.");
  };

  return {
    /** The language that is on, from the settings native sends at the start. */
    setLanguage(tag: string | null) {
      language = tag;
    },
    isOn: () => language !== null,
    /** "Turn into text" on a drawing. */
    read: (screen: EditorScreen, range: InkRange) => read({ screen, range }),
    /** "Handwriting language" in the menu. */
    choose: () => choose(null),
    answer,
    /** Native says which language is on now, and what went wrong on the way to another. */
    changed(event: Extract<NativeEvent, { type: "ink" }>) {
      const before = language;
      language = event.language;
      const waiting = open?.sheet.el.isConnected ? open : null;
      if (event.error === "download") {
        if (waiting) waiting.view.failed(NO_DOWNLOAD);
        else toast(NO_DOWNLOAD);
        return;
      }
      waiting?.sheet.close();
      open = null;
      if (event.error) toast(UNAVAILABLE);
      else if (!language) {
        if (turningOff) toast("Turning handwriting into text is off.");
      } else if (waiting?.wanted) read(waiting.wanted);
      else toast(before ? `Handwriting is now read as ${languageName(language)}.` : "Handwriting can now be turned into text.");
      turningOff = false;
    },
  };
}
