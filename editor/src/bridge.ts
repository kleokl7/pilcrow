import type { DocKind, ViewMode } from "./editor/setup";

export type SortOrder = "latest" | "oldest" | "name";
export type Template = "daily" | "meeting" | "checklist";
export type Theme = "light" | "dark" | "system";
export interface Appearance {
  theme: Theme;
  textSize: number;
  serif: boolean;
}

/**
 * Web → native. Each call is one message, {"call": name, "args": [...]}, posted to window.PilcrowNative, which
 * Android gives to the app's own page only (Bridge.kt). All arguments are strings, booleans or whole numbers.
 */
export interface NativeApi {
  ready(): void;
  openPicker(): void;
  createNote(): void;
  createFromTemplate(template: Template): void;
  setPinned(id: string, pinned: boolean): void;
  setSort(sort: SortOrder): void;
  setAppearance(theme: Theme, textSize: number, serif: boolean): void;
  openRecent(id: string): void;
  /** Opens the picker to find a note the app lost access to. The file picked there takes the old entry's place. */
  findAgain(id: string): void;
  forgetRecent(id: string): void;
  /** `token` names the document the text belongs to; it comes from that document's event. */
  docChanged(token: string, text: string): void;
  closeDocument(): void;
  retrySave(): void;
  resolveConflict(choice: "mine" | "theirs" | "copy"): void;
  answerDraftOffer(restore: boolean): void;
  setViewMode(mode: ViewMode): void;
  setLineNumbers(on: boolean): void;
  /** The thickness of the pen for handwriting, in tenths of a unit of the page. */
  setInkPen(tenths: number): void;
  /** Where the user is in the document `token` names: the cursor and the first line on screen, as offsets into the text. */
  setPosition(token: string, cursor: number, top: number): void;
  requestDrafts(): void;
  readDraft(id: string): void;
  discardDraft(id: string): void;
  copyText(text: string): void;
  openUrl(url: string): void;
  exitApp(): void;
  /** An HTML page to show. Native answers with a "page" event carrying the same `ref`. */
  preparePage(ref: string, html: string): void;
  /** The user agreed to turn handwriting into text: downloads the language. Native answers with an "ink" event. */
  turnOnInk(language: string): void;
  turnOffInk(): void;
  /** Reads a drawing (see inkRequest). Native answers with an "inkText" event carrying the same `ref`. */
  recognizeInk(ref: string, request: string): void;
}

export interface RecentNote {
  id: string;
  name: string;
  place: string;
  openedAt: number;
  unsavedAt: number | null;
  /** The app can no longer open this note without the user finding it again. */
  lost: boolean;
  pinned?: boolean;
}
export interface DraftRow {
  id: string;
  name: string;
  updatedAt: number;
  saved: boolean;
}
export type SaveStateName = "saved" | "saving" | "failed" | "conflict";

/** Native → web. Kotlin calls window.pilcrow.dispatch(jsonString). */
export type NativeEvent =
  /** Sent once, before anything else. */
  | ({ type: "settings"; viewMode: ViewMode; lineNumbers: boolean; sort?: SortOrder; inkLanguage?: string | null; inkPen?: number } & Partial<Appearance>)
  | { type: "home"; recents: RecentNote[] }
  /** `place` names where the file lives ("Drive", or "" when unknown). `cursor` and `top` are where the user left the note. */
  | {
    type: "document"; token: string; name: string; kind: DocKind; place: string; text: string; readOnly: boolean; notice: string | null;
    draftOfferAt: number | null; cursor: number; top: number; template?: Template;
  }
  | { type: "saveState"; state: SaveStateName }
  | { type: "drafts"; drafts: DraftRow[] }
  | { type: "draftText"; id: string; name: string; text: string }
  | { type: "notice"; message: string }
  /** A recent note could not be opened because access to it has ended. */
  | { type: "lost"; id: string; name: string }
  /** Where the page for `ref` is served, and whether it may run scripts. */
  | { type: "page"; ref: string; url: string; scripts: boolean }
  /** The language handwriting is read in, or null while that is off, and what went wrong on the way to another. */
  | { type: "ink"; language: string | null; error?: "download" | "unavailable" }
  /** What a drawing says, one text for each written line, or why there is none. "off": its language is no longer on the phone. */
  | { type: "inkText"; ref: string; lines?: string[]; error?: "off" | "unavailable" | "failed" }
  | { type: "back" };

const METHODS: (keyof NativeApi)[] = [
  "createFromTemplate", "setPinned", "setSort", "setAppearance",
  "ready", "openPicker", "createNote", "openRecent", "findAgain", "forgetRecent", "docChanged", "closeDocument", "retrySave",
  "resolveConflict", "answerDraftOffer", "setViewMode", "setLineNumbers", "setInkPen", "setPosition", "requestDrafts", "readDraft", "discardDraft", "copyText",
  "openUrl", "exitApp", "preparePage", "turnOnInk", "turnOffInk", "recognizeInk",
];

/** A stand-in for the Android side that records every call as "method(arg, …)". */
export function createFakeNative(log: string[]): NativeApi {
  const api = {} as Record<string, (...args: unknown[]) => void>;
  for (const name of METHODS) {
    api[name] = (...args: unknown[]) => {
      log.push(`${name}(${args.map((a) => JSON.stringify(a)).join(", ")})`);
    };
  }
  return api as unknown as NativeApi;
}

export function installDispatcher(handler: (event: NativeEvent) => void): void {
  (window as unknown as { pilcrow: { dispatch(json: string): void } }).pilcrow = {
    dispatch: (json) => handler(JSON.parse(json) as NativeEvent),
  };
}

/** The Android side, when the page runs in the app. */
export function nativeFromWindow(): NativeApi | null {
  const port = (window as unknown as { PilcrowNative?: { postMessage(message: string): void } }).PilcrowNative;
  if (!port) return null;
  const api = {} as Record<string, (...args: unknown[]) => void>;
  for (const call of METHODS) api[call] = (...args: unknown[]) => port.postMessage(JSON.stringify({ call, args }));
  return api as unknown as NativeApi;
}
