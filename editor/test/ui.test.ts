import { createFakeNative, type NativeEvent } from "../src/bridge";
import { mountApp } from "../src/ui/app";

const HOUR = 60 * 60 * 1000;

function setup() {
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById("app")!;
  const log: string[] = [];
  mountApp(root, createFakeNative(log));
  const send = (event: NativeEvent) => (window as unknown as { pilcrow: { dispatch(json: string): void } }).pilcrow.dispatch(JSON.stringify(event));
  const button = (label: string) =>
    [...root.querySelectorAll("button")].find((b) => b.textContent!.trim() === label || b.getAttribute("aria-label") === label) as HTMLButtonElement;
  const text = () => root.textContent!;
  return { root, log, send, button, text };
}

const home = (recents: Extract<NativeEvent, { type: "home" }>["recents"] = []): NativeEvent => ({ type: "home", recents });
const settings = (over: Partial<Extract<NativeEvent, { type: "settings" }>> = {}): NativeEvent => ({
  type: "settings", viewMode: "formatted", lineNumbers: false, ...over,
});
const doc = (over: Partial<Extract<NativeEvent, { type: "document" }>> = {}): NativeEvent => ({
  type: "document", token: "t1", name: "Weekly review.md", kind: "markdown", place: "Drive", text: "# Title\n\nbody", readOnly: false, notice: null, draftOfferAt: null,
  cursor: 0, top: 0, ...over,
});

afterEach(() => vi.useRealTimers());

test("the app tells native when it is ready", () => {
  const { log } = setup();
  expect(log).toEqual(["ready()"]);
});

/** The day the tests below take place on. Only the clock is fixed; timers run as usual. */
const onDecember21 = () => vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 21, 15, 0) });

test("home lists recents and shows unsaved changes in the caret colour", () => {
  onDecember21();
  const { root, send } = setup();
  const at = new Date(2026, 10, 16, 14, 2).getTime();
  send(home([
    { id: "id1", name: "Quick note.md", place: "Drive", openedAt: Date.now() - 2 * HOUR, unsavedAt: null, lost: false },
    { id: "id2", name: "Content calendar.md", place: "Drive", openedAt: Date.now() - 30 * HOUR, unsavedAt: at, lost: false },
  ]));
  const rows = [...root.querySelectorAll(".pc-note")];
  expect(rows.length).toBe(2);
  expect(rows[0].querySelector(".pc-note-name")!.textContent).toBe("Quick note");
  expect(rows[0].querySelector(".pc-note-place")!.textContent).toBe("Drive");
  expect(rows[0].querySelector("time")!.textContent).toBe("2 h ago");
  const unsaved = rows[1].querySelector(".pc-note-place")!;
  expect(unsaved.textContent).toBe("Unsaved changes from 16 Nov, 14:02");
  expect(unsaved.classList.contains("unsaved")).toBe(true);
});

test("empty home invites to open a note", () => {
  const { send, text } = setup();
  send(home());
  expect(text()).toContain("Your first note");
  expect(text()).toContain("Open a file from your phone or Drive");
});

test("buttons call the bridge", () => {
  const { root, log, send, button } = setup();
  send(home([{ id: "id1", name: "A.md", place: "Drive", openedAt: Date.now(), unsavedAt: null, lost: false }]));
  button("Open a note").click();
  button("New note").click();
  (root.querySelector(".pc-note") as HTMLButtonElement).click();
  expect(log).toEqual(["ready()", "openPicker()", "createNote()", 'openRecent("id1")']);
});

test("document event opens the editor with the stored view mode", () => {
  const { send, button, root } = setup();
  send(settings({ viewMode: "source" }));
  send(doc());
  expect(root.querySelector(".pc-name")!.textContent).toBe("Weekly review");
  expect(button("Show Markdown source").getAttribute("aria-pressed")).toBe("true");
  expect(root.querySelector(".cm-editor")!.classList.contains("pc-source")).toBe(true);
});

test("the pilcrow button switches mode and tells native", () => {
  const { send, button, log, root } = setup();
  send(home());
  send(doc());
  expect(button("Show Markdown source").getAttribute("aria-pressed")).toBe("false");
  button("Show Markdown source").click();
  expect(log).toContain('setViewMode("source")');
  expect(button("Show Markdown source").getAttribute("aria-pressed")).toBe("true");
  expect(root.querySelector(".cm-content")!.textContent).toContain("# Title");
});

test("save state line follows native", () => {
  const { send, root, log } = setup();
  send(home());
  send(doc());
  const state = () => root.querySelector(".pc-state") as HTMLElement;
  expect(state().textContent).toBe("Saved to Drive");
  send({ type: "saveState", state: "saving" });
  expect(state().textContent).toBe("Saving…");
  send({ type: "saveState", state: "failed" });
  expect(state().textContent).toBe("Not saved. Tap to retry");
  expect(state().classList.contains("unsaved")).toBe(true);
  state().click();
  expect(log).toContain("retrySave()");
});

test("conflict sheet offers exactly three choices", () => {
  const { send, root, log, button } = setup();
  send(home());
  send(doc());
  send({ type: "saveState", state: "conflict" });
  const sheet = root.querySelector(".pc-sheet")!;
  expect(sheet.textContent).toContain("This note changed on another device after you opened it.");
  expect([...sheet.querySelectorAll("button b")].map((b) => b.textContent)).toEqual(["Keep mine", "Load theirs", "Save mine as a copy"]);
  // Each answer says what happens to the version that is not kept.
  expect([...sheet.querySelectorAll("button small")].every((b) => b.textContent!.length > 20)).toBe(true);
  (sheet.querySelectorAll("button")[1] as HTMLButtonElement).click();
  expect(log).toContain('resolveConflict("theirs")');
  send({ type: "back" });
  expect(root.querySelector(".pc-sheet")).not.toBeNull();
  send({ type: "saveState", state: "saved" });
  expect(root.querySelector(".pc-sheet")).toBeNull();
});

test("read-only document hides the toolbar and shows the notice", () => {
  const { send, root, text } = setup();
  send(home());
  send(doc({ readOnly: true, notice: "This file is larger than 5 MB, so it opens read-only." }));
  expect(root.querySelector(".pc-toolbar")).toBeNull();
  expect(text()).toContain("This file is larger than 5 MB, so it opens read-only.");
});

test("an editable document has the toolbar", () => {
  const { send, root } = setup();
  send(home());
  send(doc());
  expect(root.querySelector(".pc-toolbar")).not.toBeNull();
});

test("draft offer answers native", () => {
  onDecember21();
  const { send, log, button, text, root } = setup();
  send(home());
  send(doc({ draftOfferAt: new Date(2026, 10, 16, 9, 5).getTime() }));
  expect(text()).toContain("Restore unsaved changes from 16 Nov, 09:05?");
  button("Restore").click();
  expect(log).toContain("answerDraftOffer(true)");
  expect(root.querySelector(".pc-offer")).toBeNull();
});

test("back closes a sheet before leaving the editor, and leaves the app from home", () => {
  const { send, root, log, button } = setup();
  send(home());
  send(doc());
  button("More").click();
  expect(root.querySelector(".pc-sheet")).not.toBeNull();
  send({ type: "back" });
  expect(root.querySelector(".pc-sheet")).toBeNull();
  expect(root.querySelector(".cm-editor")).not.toBeNull();
  send({ type: "back" });
  expect(log).toContain("closeDocument()");
  send(home());
  expect(root.querySelector(".cm-editor")).toBeNull();
  send({ type: "back" });
  expect(log[log.length - 1]).toBe("exitApp()");
});

test("typing reports docChanged with the full text", () => {
  vi.useFakeTimers();
  const { send, root, log } = setup();
  send(home());
  send(doc({ text: "abc" }));
  const view = (root.querySelector(".cm-editor") as unknown as { pilcrowView: import("@codemirror/view").EditorView }).pilcrowView;
  view.dispatch({ changes: { from: 3, insert: "x" } });
  vi.advanceTimersByTime(250);
  expect(log).toContain('docChanged("t1", "abcx")');
});

const viewOf = (root: HTMLElement) => (root.querySelector(".cm-editor") as unknown as { pilcrowView: import("@codemirror/view").EditorView }).pilcrowView;

test("back sends what was just typed before it closes the note", () => {
  vi.useFakeTimers();
  const { send, root, log, button } = setup();
  send(home());
  send(doc({ text: "abc" }));
  viewOf(root).dispatch({ changes: { from: 3, insert: " last words" } });
  button("Back").click();
  expect(log.slice(-2)).toEqual(['docChanged("t1", "abc last words")', "closeDocument()"]);
  viewOf(root).dispatch({ changes: { from: 0, insert: "more " } });
  send({ type: "back" });
  expect(log.slice(-2)).toEqual(['docChanged("t1", "more abc last words")', "closeDocument()"]);
});

test("the last words of a note that is being replaced carry that note's token", () => {
  vi.useFakeTimers();
  const { send, root, log } = setup();
  send(home());
  send(doc({ token: "t1", text: "note A" }));
  viewOf(root).dispatch({ changes: { from: 6, insert: " plus" } });
  send(doc({ token: "t2", name: "B.md", text: "note B" }));
  expect(log).toContain('docChanged("t1", "note A plus")');
  viewOf(root).dispatch({ changes: { from: 6, insert: "!" } });
  vi.advanceTimersByTime(250);
  expect(log[log.length - 1]).toBe('docChanged("t2", "note B!")');
});

test("typed text is sent at once when the app leaves the screen", () => {
  vi.useFakeTimers();
  const { send, root, log } = setup();
  send(home());
  send(doc({ text: "abc" }));
  viewOf(root).dispatch({ changes: { from: 3, insert: "x" } });
  Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  expect(log[log.length - 1]).toBe('docChanged("t1", "abcx")');
});

test("the menu opens drafts, and a draft can be copied or deleted", () => {
  const { send, root, log, button } = setup();
  send(home());
  button("More").click();
  button("Recent drafts").click();
  expect(log).toContain("requestDrafts()");
  send({ type: "drafts", drafts: [{ id: "d1", name: "Ideas.md", updatedAt: Date.now() - HOUR, saved: false }] });
  (root.querySelector(".pc-sheet .pc-note") as HTMLButtonElement).click();
  expect(log).toContain('readDraft("d1")');
  send({ type: "draftText", id: "d1", name: "Ideas.md", text: "my lost words" });
  expect(root.querySelector(".pc-sheet")!.textContent).toContain("my lost words");
  button("Copy all").click();
  expect(log).toContain('copyText("my lost words")');
  button("Delete").click();
  expect(log).not.toContain('discardDraft("d1")');
  button("Cancel").click();
  expect(log).not.toContain('discardDraft("d1")');
  button("Delete").click();
  button("Delete draft").click();
  expect(log).toContain('discardDraft("d1")');
});

test("a notice shows and goes away", () => {
  vi.useFakeTimers();
  const { send, root } = setup();
  send(home());
  send({ type: "notice", message: "Pilcrow no longer has access to this note. Pick it again." });
  expect(root.querySelector(".pc-toast")!.textContent).toBe("Pilcrow no longer has access to this note. Pick it again.");
  vi.advanceTimersByTime(4000);
  expect(root.querySelector(".pc-toast")).toBeNull();
});

test("a note the app can no longer reach says so on home", () => {
  const { root, send } = setup();
  send(home([{ id: "id1", name: "Quick note.md", place: "Drive", openedAt: Date.now(), unsavedAt: null, lost: true }]));
  expect(root.querySelector(".pc-note-place")!.textContent).toBe("No access. Tap to find it again");
});

test("unsaved changes outrank lost access on home", () => {
  onDecember21();
  const { root, send } = setup();
  const at = new Date(2026, 10, 16, 14, 2).getTime();
  send(home([{ id: "id1", name: "Quick note.md", place: "Drive", openedAt: Date.now(), unsavedAt: at, lost: true }]));
  expect(root.querySelector(".pc-note-place")!.textContent).toBe("Unsaved changes from 16 Nov, 14:02");
});

test("a lost note explains itself, then finds the note again or takes it off the list", () => {
  const { root, send, log, button } = setup();
  send(home());
  send({ type: "lost", id: "id1", name: "Quick note.md" });
  const sheet = root.querySelector(".pc-sheet")!;
  expect(sheet.textContent).toContain("Quick note");
  expect([...sheet.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Find it again", "Remove from recents"]);
  button("Find it again").click();
  expect(log[log.length - 1]).toBe('findAgain("id1")');
  expect(root.querySelector(".pc-sheet")).toBeNull();
  send({ type: "lost", id: "id1", name: "Quick note.md" });
  button("Remove from recents").click();
  expect(log[log.length - 1]).toBe('forgetRecent("id1")');
  send({ type: "lost", id: "id1", name: "Quick note.md" });
  send({ type: "back" });
  expect(root.querySelector(".pc-sheet")).toBeNull();
});

test("line numbers follow the stored setting", () => {
  const { send, root } = setup();
  send(settings({ lineNumbers: true }));
  send(doc());
  expect(root.querySelector(".cm-editor")!.classList.contains("pc-lines")).toBe(true);
});

test("the menu turns line numbers on and off and tells native", () => {
  const { send, root, log, button } = setup();
  send(settings());
  send(doc());
  const editor = () => root.querySelector(".cm-editor")!;
  expect(editor().classList.contains("pc-lines")).toBe(false);
  button("More").click();
  button("Show line numbers").click();
  expect(log[log.length - 1]).toBe("setLineNumbers(true)");
  expect(editor().classList.contains("pc-lines")).toBe(true);
  button("More").click();
  button("Hide line numbers").click();
  expect(log[log.length - 1]).toBe("setLineNumbers(false)");
  expect(editor().classList.contains("pc-lines")).toBe(false);
  send(home());
  send(doc({ token: "t2" }));
  expect(editor().classList.contains("pc-lines")).toBe(false);
});

test.each([
  ["Drive", "Saved to Drive"],
  ["Nextcloud", "Saved to Nextcloud"],
  ["This phone", "Saved on this phone"],
  ["", "Saved"],
])("a note that lives in %j says %j when it is saved", (place, want) => {
  const { send, root } = setup();
  send(doc({ place }));
  expect(root.querySelector(".pc-state")!.textContent).toBe(want);
  send({ type: "saveState", state: "saving" });
  send({ type: "saveState", state: "saved" });
  expect(root.querySelector(".pc-state")!.textContent).toBe(want);
});

test("a draft says whether it was saved, without naming a place", () => {
  const { send, root } = setup();
  send(home());
  send({ type: "drafts", drafts: [{ id: "d1", name: "A.md", updatedAt: Date.now(), saved: false }, { id: "d2", name: "B.md", updatedAt: Date.now(), saved: true }] });
  expect([...root.querySelectorAll(".pc-sheet .pc-note-place")].map((el) => el.textContent)).toEqual(["Not saved", "Saved"]);
  expect([...root.querySelectorAll(".pc-sheet time")].map((el) => el.textContent)).toEqual(["Just now", "Just now"]);
});

test("a note opens with the cursor where it was left", () => {
  const { send, root } = setup();
  send(doc({ text: "one\ntwo\nthree", cursor: 5, top: 4 }));
  expect(viewOf(root).state.selection.main.head).toBe(5);
});

test("a remembered place past the end of a file that got shorter stops at its end", () => {
  const { send, root } = setup();
  send(doc({ text: "abc", cursor: 999, top: 999 }));
  expect(viewOf(root).state.selection.main.head).toBe(3);
});

test("closing a note tells native where the cursor was, before the note is closed", () => {
  const { send, root, log, button } = setup();
  send(doc({ text: "one\ntwo" }));
  viewOf(root).dispatch({ selection: { anchor: 6 } });
  button("Back").click();
  expect(log.slice(-2)).toEqual(['setPosition("t1", 6, 0)', "closeDocument()"]);
});

test("leaving the app tells native where the cursor was", () => {
  const { send, root, log } = setup();
  send(doc({ text: "one\ntwo" }));
  viewOf(root).dispatch({ selection: { anchor: 2 } });
  Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  expect(log).toContain('setPosition("t1", 2, 0)');
});

test("Find in note opens the find bar, and back closes it before it closes the note", () => {
  const { send, root, log, button } = setup();
  send(doc());
  button("More").click();
  button("Find in note").click();
  expect(root.querySelector(".pc-find")).not.toBeNull();
  send({ type: "back" });
  expect(root.querySelector(".pc-find")).toBeNull();
  expect(log).not.toContain("closeDocument()");
  send({ type: "back" });
  expect(log).toContain("closeDocument()");
});

test("a remembered cursor never lands inside an emoji, where typing would break it", () => {
  const { send, root } = setup();
  send(doc({ text: "a😀b", cursor: 2 }));
  expect(viewOf(root).state.selection.main.head).toBe(1);
});

function recent(id: string, name: string, openedAt: number, pinned = false) {
  return { id, name, openedAt, pinned, place: "Drive", lost: false, unsavedAt: null };
}

test("pins form their own group and each group follows the chosen order", () => {
  const { send, button, root, log } = setup();
  const names = () => [...root.querySelectorAll(".pc-entry .pc-note-name")].map(el => el.textContent);
  send(settings({ sort: "oldest" }));
  send(home([recent("1", "Beta.md", 100), recent("2", "First.md", 200, true), recent("3", "Alpha.md", 300)]));
  expect(names()).toEqual(["First", "Beta", "Alpha"]);
  button("Sort notes: Oldest first").click();
  button("Name A–Z").click();
  expect(names()).toEqual(["First", "Alpha", "Beta"]);
  expect(log).toContain('setSort("name")');
  button("Options for First").click();
  button("Unpin note").click();
  expect(log).toContain('setPinned("2", false)');
  button("Options for Beta").click();
  button("Pin note").click();
  expect(log).toContain('setPinned("1", true)');
  button("Options for Alpha").click();
  button("Remove from recents").click();
  expect(log).toContain('forgetRecent("3")');
});

test("file name and location search is local, survives a round trip and clears on back", () => {
  const { root, log, send, text } = setup();
  const files = [recent("1", "Summer.md", 400, true), { ...recent("2", "Notes.csv", 100), place: "This phone" }];
  send(home(files));
  const input = root.querySelector<HTMLInputElement>(".pc-search input")!;
  const filter = (value: string) => { input.value = value; input.dispatchEvent(new Event("input")); };
  filter("absent");
  expect(text()).toContain("No matching notes");
  filter("  PHONE ");
  expect(text()).toContain("Notes.csv");
  expect(text()).not.toContain("Summer");
  filter(".MD");
  expect(log).toEqual(["ready()"]);
  root.querySelector<HTMLButtonElement>(".pc-note")!.click();
  expect(log.at(-1)).toBe('openRecent("1")');
  send(doc());
  send(home(files));
  expect(text()).not.toContain("Notes.csv");
  send({ type: "back" });
  expect(text()).toContain("Notes.csv");
  expect(log).not.toContain("exitApp()");
});

test.each(["daily", "meeting", "checklist"] as const)("the %s template is a single undoable edit", (template) => {
  const { root, log, send, button } = setup();
  send(home());
  button({ daily: "Daily note", meeting: "Meeting notes", checklist: "Checklist" }[template]).click();
  expect(log.at(-1)).toBe(`createFromTemplate("${template}")`);
  send(doc({ text: "", template }));
  const value = () => viewOf(root).state.doc.toString();
  expect(value()).toContain("- [ ] ");
  expect(button("Undo").disabled).toBe(false);
  const inserted = value();
  button("Undo").click();
  expect(value()).toBe("");
  expect(button("Redo").disabled).toBe(false);
  button("Redo").click();
  expect(value()).toBe(inserted);
  button("Back").click();
  expect(log).toContain(`docChanged("t1", ${JSON.stringify(inserted)})`);
});

test("a template cannot replace text, a pending draft or a read-only file", () => {
  const { root, log, send, button } = setup();
  for (const options of [{ text: "keep" }, { text: "", draftOfferAt: 12 }, { text: "", readOnly: true }]) {
    send(doc({ ...options, template: "daily" }));
    expect(viewOf(root).state.doc.toString()).toBe(options.text);
    button("Back").click();
  }
  expect(log.some(call => call.startsWith("docChanged"))).toBe(false);
});

test("outline follows the parsed note and jumps to headings or tasks without editing", () => {
  const { root, log, send, button } = setup();
  const text = "---\ntype: note\n---\n\n# Title\n\n```\n# Wrong\n- [ ] Skipped\n```\n\nLater\n-----\n\n- [x] Done\n- [ ] Next";
  send(doc({ text }));
  button("Note outline").click();
  const entries = () => root.querySelectorAll<HTMLButtonElement>(".pc-jump");
  expect(entries()).toHaveLength(2);
  expect(entries()[1].textContent).toContain("Later");
  entries()[1].click();
  expect(viewOf(root).state.selection.main.head).toBe(text.indexOf("Later") + 5);
  expect(root.querySelector(".pc-sheet")).toBeNull();
  button("Note outline").click();
  button("Tasks 1/2").click();
  expect(entries()).toHaveLength(2);
  entries()[1].click();
  expect(viewOf(root).state.selection.main.head).toBe(text.length);
  expect(log.some(call => call.startsWith("docChanged"))).toBe(false);
});

test("appearance follows native settings and updates the existing editor in place", () => {
  const { root, log, send, button } = setup();
  send(settings({ theme: "dark", serif: true, textSize: 19 }));
  send(doc());
  const original = viewOf(root);
  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(root.style.getPropertyValue("--text-size")).toBe("19px");
  button("More").click();
  button("Appearance").click();
  button("Light").click();
  button("Sans").click();
  button("Largest").click();
  expect(log.at(-1)).toBe('setAppearance("light", 21, false)');
  expect(document.documentElement.dataset.theme).toBe("light");
  button("System").click();
  expect(document.documentElement.dataset.theme).toBeUndefined();
  button("Done").click();
  expect(viewOf(root)).toBe(original);
  expect(root.querySelector(".pc-sheet")).toBeNull();
});

test("copy all uses the latest source, including markup hidden in the editor", () => {
  const { root, log, send, button } = setup();
  send(doc({ text: "**one**" }));
  viewOf(root).dispatch({ changes: { from: 7, insert: " two" } });
  button("More").click();
  button("Copy all text").click();
  expect(log.at(-1)).toBe('copyText("**one** two")');
});

test("a time without its day is only used for today", async () => {
  const { dayAndTime } = await import("../src/ui/dom");
  const now = new Date(2026, 11, 21, 15, 0).getTime();
  expect(dayAndTime(new Date(2026, 11, 21, 1, 58).getTime(), now)).toBe("01:58");
  expect(dayAndTime(new Date(2026, 11, 20, 23, 58).getTime(), now)).toBe("yesterday, 23:58");
  expect(dayAndTime(new Date(2026, 11, 3, 9, 5).getTime(), now)).toBe("3 Dec, 09:05");
  expect(dayAndTime(new Date(2025, 10, 3, 9, 5).getTime(), now)).toBe("3 Nov 2025, 09:05");
});

test("home stays where it was scrolled to when a note is pinned, and after a note is closed", () => {
  const { send, root } = setup();
  const files = Array.from({ length: 20 }, (_, i) => recent(String(i), `Note ${i}.md`, 1000 - i));
  send(home(files));
  const scroller = () => root.querySelector(".pc-home-scroll")!;
  scroller().scrollTop = 420;
  send(home([{ ...files[0], pinned: true }, ...files.slice(1)]));
  expect(scroller().scrollTop).toBe(420);
  send(doc());
  send(home(files));
  expect(scroller().scrollTop).toBe(420);
});

test("the times on home are worked out again when the app comes back to the screen", () => {
  vi.useFakeTimers({ toFake: ["Date"], now: 10 * HOUR });
  const { send, root } = setup();
  send(home([recent("1", "A.md", 10 * HOUR)]));
  const time = () => root.querySelector("time")!.textContent;
  expect(time()).toBe("Just now");
  vi.setSystemTime(10 * HOUR + 5 * 60_000);
  document.dispatchEvent(new Event("visibilitychange"));
  expect(time()).toBe("5 min ago");
});

test("only unsaved words are marked as unsaved; a note without access is not", () => {
  const { send, root } = setup();
  send(home([{ ...recent("1", "A.md", 2), lost: true }, { ...recent("2", "B.md", 1), unsavedAt: 1 }]));
  expect([...root.querySelectorAll(".pc-note")].map((el) => el.classList.contains("unsaved"))).toEqual([false, true]);
});

test("the sort button says which order is on", () => {
  const { send, root } = setup();
  send(settings({ sort: "name" }));
  send(home([recent("1", "A.md", 1)]));
  expect(root.querySelector(".pc-sort")!.getAttribute("aria-label")).toBe("Sort notes: Name A–Z");
});

const focusText = (root: HTMLElement, on = true) => root.querySelector(".cm-content")!.dispatchEvent(new FocusEvent(on ? "focus" : "blur"));

test("a note opens for reading: the formatting buttons come with the cursor", () => {
  const { send, root } = setup();
  send(doc({ text: "---\ntype: note\n---\n\nbody" }));
  const bar = root.querySelector<HTMLElement>(".pc-toolbar")!;
  const formatting = root.querySelector<HTMLElement>(".pc-tb-scroll")!;
  expect(bar.hidden).toBe(true);
  focusText(root);
  expect([bar.hidden, formatting.hidden]).toEqual([false, false]);
  focusText(root, false);
  expect(bar.hidden).toBe(true);
});

test("a change made while reading can be undone from the bar", () => {
  const { send, root, button } = setup();
  send(doc({ text: "- [ ] a" }));
  viewOf(root).dispatch({ changes: { from: 3, to: 4, insert: "x" }, userEvent: "input.toggle" });
  const bar = root.querySelector<HTMLElement>(".pc-toolbar")!;
  expect([bar.hidden, root.querySelector<HTMLElement>(".pc-tb-scroll")!.hidden]).toEqual([false, true]);
  button("Undo").click();
  expect(viewOf(root).state.doc.toString()).toBe("- [ ] a");
});

test("a new, empty note is ready to type in", () => {
  const { send, root } = setup();
  send(doc({ text: "" }));
  expect(root.querySelector<HTMLElement>(".pc-toolbar")!.hidden).toBe(false);
  send(doc({ text: "", readOnly: true }));
  expect(viewOf(root).hasFocus).toBe(false);
});
