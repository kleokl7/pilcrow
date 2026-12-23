import { undo } from "@codemirror/commands";
import type { EditorView } from "@codemirror/view";
import { type NativeEvent, createFakeNative } from "../src/bridge";
import { type Drawing, inkBlock, parseInk } from "../src/ink/format";
import { mountApp } from "../src/ui/app";

const drawing: Drawing = { width: 384, strokes: [[{ x: 10, y: 20, p: 128 }, { x: 60, y: 24, p: 128 }]] };
const BLOCK = inkBlock(drawing);

function setup(over: Partial<Extract<NativeEvent, { type: "document" }>> = {}) {
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById("app")!;
  const log: string[] = [];
  mountApp(root, createFakeNative(log));
  const send = (event: NativeEvent) => (window as unknown as { pilcrow: { dispatch(json: string): void } }).pilcrow.dispatch(JSON.stringify(event));
  const doc = (more: typeof over = {}): NativeEvent => ({
    type: "document", token: "t1", name: "Note.md", kind: "markdown", place: "Drive", text: "Hello\n\nworld", readOnly: false, notice: null, draftOfferAt: null, cursor: 0, top: 0, ...over, ...more,
  });
  send({ type: "home", recents: [] });
  send(doc());
  const all = (scope: ParentNode = root) => [...scope.querySelectorAll("button")];
  const button = (label: string, scope?: ParentNode) => all(scope).filter((b) => (b.getAttribute("aria-label") ?? b.textContent!.trim()) === label).pop()!;
  const page = () => root.querySelector<HTMLElement>(".pc-write");
  const view = () => (root.querySelector(".cm-editor") as unknown as { pilcrowView: EditorView }).pilcrowView;
  const stroke = (x: number, y: number) => {
    const sheet = page()!.querySelector(".pc-write-sheet")!;
    for (const name of ["pointerdown", "pointerup"]) sheet.dispatchEvent(new PointerEvent(name, { bubbles: true, pointerId: 1, pointerType: "touch", clientX: x, clientY: y }));
  };
  /** The text of each docChanged call for a document. */
  const sent = (token = "t1") => log.filter((l) => l.startsWith(`docChanged("${token}"`)).map((l) => JSON.parse(`[${l.slice("docChanged(".length, -1)}]`)[1] as string);
  const inkIn = (text: string) => parseInk(/```handwriting\n(.*)\n```/.exec(text)?.[1] ?? "");
  return { root, log, send, doc, button, page, view, stroke, sent, inkIn, text: () => view().state.doc.toString() };
}
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test("the pen button opens a page over the note, and Done puts the drawing in it", () => {
  const { button, page, view, stroke, sent, text, root } = setup();
  view().focus();
  button("Handwriting").click();
  expect(page()).not.toBeNull();
  // The keyboard has nothing to do on the page.
  expect(view().hasFocus).toBe(false);
  expect(root.querySelector<HTMLElement>(".pc-editor-host")!.inert).toBe(true);
  stroke(30, 40);
  button("Done").click();
  expect(page()).toBeNull();
  expect(root.querySelector<HTMLElement>(".pc-editor-host")!.inert).toBe(false);
  expect(text()).toMatch(/^Hello\n\n```handwriting\nv1 384 [\w-]+\n```\n\nworld$/);
  expect(root.querySelector(".pc-ink")).not.toBeNull();
  // It leaves for the file at once.
  expect(sent().pop()).toBe(text());
});

test("the pen button is there in the source view too, but not in a read-only note or a file that is not Markdown", () => {
  const source = setup();
  source.button("Show Markdown source").click();
  expect(source.button("Handwriting")).toBeDefined();
  expect(setup({ readOnly: true }).button("Handwriting")).toBeUndefined();
  expect(setup({ name: "a.csv", kind: "csv", text: "a,b" }).button("Handwriting")).toBeUndefined();
});

test("strokes go to native while the page is open, and the note itself waits for Done", () => {
  const { button, stroke, sent, inkIn, text } = setup();
  button("Handwriting").click();
  stroke(30, 40);
  vi.advanceTimersByTime(250);
  expect(inkIn(sent().pop()!)!.strokes.length).toBe(1);
  stroke(50, 40);
  vi.advanceTimersByTime(250);
  expect(inkIn(sent().pop()!)!.strokes.length).toBe(2);
  expect(text()).toBe("Hello\n\nworld");
});

test("a drawing of many strokes is one step in the note's history", () => {
  const { button, stroke, view, text } = setup();
  button("Handwriting").click();
  for (let i = 0; i < 5; i++) stroke(30 + i, 40);
  button("Done").click();
  undo(view());
  expect(text()).toBe("Hello\n\nworld");
});

test("words typed just before the page opens go out before the strokes, never after them", () => {
  const { button, stroke, view, sent, inkIn } = setup();
  view().dispatch({ changes: { from: 5, insert: " there" }, userEvent: "input.type" });
  button("Handwriting").click();
  expect(sent()).toEqual(["Hello there\n\nworld"]);
  stroke(30, 40);
  vi.advanceTimersByTime(2000);
  const last = sent().pop()!;
  expect(last).toContain("Hello there");
  expect(inkIn(last)!.strokes.length).toBe(1);
});

test("Android's Back keeps the handwriting, and does not leave the note", () => {
  const { button, stroke, send, page, text, log } = setup();
  button("Handwriting").click();
  stroke(30, 40);
  send({ type: "back" });
  expect(page()).toBeNull();
  expect(text()).toContain("```handwriting");
  expect(log).not.toContain("closeDocument()");
});

test("Cancel asks, and then puts the saved text back as it was", () => {
  const { button, stroke, page, text, sent, root } = setup();
  button("Handwriting").click();
  stroke(30, 40);
  vi.advanceTimersByTime(250);
  button("Cancel").click();
  expect(root.querySelector(".pc-sheet")!.textContent).toContain("Discard this handwriting?");
  button("Keep writing").click();
  expect(page()).not.toBeNull();
  button("Cancel").click();
  button("Discard").click();
  expect(page()).toBeNull();
  expect(root.querySelector(".pc-sheet")).toBeNull();
  expect(text()).toBe("Hello\n\nworld");
  expect(sent().pop()).toBe("Hello\n\nworld");
});

test("Edit opens the drawing, and a change rewrites it in place", () => {
  const { root, button, stroke, inkIn, text } = setup({ text: `Hello\n\n${BLOCK}\n\nworld` });
  root.querySelector(".pc-ink svg")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  button("Edit").click();
  stroke(100, 100);
  button("Done").click();
  expect(inkIn(text())!.strokes).toEqual([drawing.strokes[0], [{ x: 100, y: 100, p: 128 }]]);
  expect(text().replace(/v1 .*/, "")).toBe(`Hello\n\n${BLOCK}\n\nworld`.replace(/v1 .*/, ""));
});

test("looking at a drawing and closing it changes and sends nothing", () => {
  const { root, button, log } = setup({ text: `Hello\n\n${BLOCK}\n\nworld` });
  root.querySelector(".pc-ink svg")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  button("Edit").click();
  button("Done").click();
  vi.advanceTimersByTime(1000);
  expect(log.some((l) => l.startsWith("docChanged"))).toBe(false);
});

test("undoing everything on the page before Done sends the old text again", () => {
  const { button, stroke, sent, text } = setup();
  button("Handwriting").click();
  stroke(30, 40);
  vi.advanceTimersByTime(250);
  button("Undo", document.querySelector(".pc-write")!).click();
  button("Done").click();
  expect(text()).toBe("Hello\n\nworld");
  expect(sent().pop()).toBe("Hello\n\nworld");
});

test("leaving the app sends the strokes at once and keeps the page open", () => {
  const { button, stroke, sent, inkIn, page } = setup();
  button("Handwriting").click();
  stroke(30, 40);
  Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  expect(inkIn(sent().pop()!)!.strokes.length).toBe(1);
  expect(page()).not.toBeNull();
});

test("the conflict question comes over the page, and Keep mine goes back to it", () => {
  const { button, stroke, send, page, root, log } = setup();
  button("Handwriting").click();
  stroke(30, 40);
  send({ type: "saveState", state: "conflict" });
  expect(root.querySelector(".pc-sheet")!.textContent).toContain("Which version should you keep?");
  send({ type: "back" });
  expect(page()).not.toBeNull();
  root.querySelector<HTMLButtonElement>(".pc-choice")!.click();
  expect(log).toContain('resolveConflict("mine")');
  send({ type: "saveState", state: "saved" });
  expect(root.querySelector(".pc-sheet")).toBeNull();
  expect(page()).not.toBeNull();
});

test("when another version of the note takes its place, the last strokes go out under the old one's name", () => {
  const { button, stroke, send, doc, page, sent, inkIn } = setup();
  button("Handwriting").click();
  stroke(30, 40);
  send(doc({ token: "t2", text: "theirs" }));
  expect(page()).toBeNull();
  expect(inkIn(sent("t1").pop()!)!.strokes.length).toBe(1);
  vi.advanceTimersByTime(1000);
  expect(sent("t2")).toEqual([]);
});

test("a note that is almost full takes no more handwriting and says why", () => {
  const { button, stroke, root, text } = setup({ text: "x".repeat(4.6 * 1024 * 1024) });
  button("Handwriting").click();
  if (document.querySelector(".pc-write")) stroke(30, 40);
  expect(root.querySelector(".pc-toast")!.textContent).toBe("This note is almost full. Start a new note for more handwriting.");
  if (document.querySelector(".pc-write")) button("Done").click();
  expect(text()).not.toContain("handwriting");
});

test("the thickness of the pen is remembered, on the phone too", () => {
  const { button, stroke, log, inkIn, text } = setup();
  button("Handwriting").click();
  button("Pen").click();
  button("Extra thick").click();
  expect(log).toContain("setInkPen(60)");
  stroke(30, 40);
  button("Done").click();
  expect(inkIn(text())!.strokes[0][0].pen).toBe(6);
  button("Handwriting").click();
  stroke(30, 80);
  button("Pen").click();
  expect(button("Extra thick").getAttribute("aria-pressed")).toBe("true");
});

test("a pen from the settings is taken up, and one that does not exist is not", () => {
  const { button, send } = setup();
  const settings = (inkPen: number): NativeEvent => ({ type: "settings", viewMode: "formatted", lineNumbers: false, inkPen });
  for (const [inkPen, name] of [[14, "Fine"], [55, "Medium"]] as const) {
    send(settings(inkPen));
    send({ type: "home", recents: [] });
    send({ type: "document", token: "t" + inkPen, name: "Note.md", kind: "markdown", place: "", text: "", readOnly: false, notice: null, draftOfferAt: null, cursor: 0, top: 0 });
    button("Handwriting").click();
    button("Pen").click();
    expect(button(name).getAttribute("aria-pressed")).toBe("true");
    button("Cancel").click();
  }
});
