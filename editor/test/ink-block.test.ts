import { history, redo, undo } from "@codemirror/commands";
import { SearchQuery, getSearchQuery, replaceAll, setSearchQuery } from "@codemirror/search";
import { EditorSelection } from "@codemirror/state";
import { type EditorView, runScopeHandlers } from "@codemirror/view";
import type { Drawing } from "../src/ink/format";
import { inkBlock, inkData } from "../src/ink/format";
import { composeInk, inkBlocks, insertInk, insertInkText, replaceInk } from "../src/ink/block";
import { insertLink, toggleBold, toggleBullet } from "../src/editor/commands";
import { openFind } from "../src/editor/find";
import { type PilcrowEditor, type ViewMode, createEditor } from "../src/editor/setup";
import { draftText } from "../src/ui/sheets";
import { outline } from "../src/ui/outline";

const drawing: Drawing = { width: 384, strokes: [[{ x: 10, y: 20, p: 128 }, { x: 60, y: 24, p: 128 }], [{ x: 80, y: 40, p: 200 }]] };
const other: Drawing = { width: 384, strokes: [[{ x: 1, y: 2, p: 128 }]] };
const BLOCK = inkBlock(drawing);

let editor: PilcrowEditor;
const edited: unknown[] = [];
const texted: unknown[] = [];
afterEach(() => editor?.destroy());

function open(doc: string, over: { mode?: ViewMode; readOnly?: boolean; cursor?: number } = {}) {
  document.body.innerHTML = "";
  edited.length = texted.length = 0;
  editor = createEditor({
    parent: document.body, doc, mode: over.mode ?? "formatted", readOnly: over.readOnly ?? false, cursor: over.cursor,
    onChange: () => {}, onOpenUrl: () => {}, ink: { edit: (range) => edited.push(range), toText: (range) => texted.push(range) },
  });
  return editor.view;
}
const ink = () => document.querySelector<HTMLElement>(".pc-ink")!;
const tap = (el: Element) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const action = (label: string) => [...ink().querySelectorAll("button")].find((b) => b.textContent === label && !b.closest("[hidden]"));
const press = (view: EditorView, key: string) => runScopeHandlers(view, new KeyboardEvent("keydown", { key }), "editor");
const text = () => editor.getText();
const head = () => editor.view.state.selection.main.head;

describe("in the formatted view", () => {
  test("a drawing is drawn, wherever the cursor is", () => {
    const doc = `Hi\n\n${BLOCK}\n\nthere`;
    const view = open(doc);
    expect(ink().querySelector("svg")!.getAttribute("viewBox")).toMatch(/^0 [\d.]+ 384 [\d.]+$/);
    expect(ink().querySelectorAll("path").length).toBe(2);
    expect(view.contentDOM.textContent).not.toContain("handwriting");
    view.focus();
    view.dispatch({ selection: { anchor: 4 + 5 } });
    expect(ink()).not.toBeNull();
    expect(view.contentDOM.textContent).not.toContain("v1 384");
  });

  test("a block with another language, or an example inside a longer fence, stays code", () => {
    open("```js\nv1 384 AAAA\n```\n\n````\n" + BLOCK + "\n````\n\n- a\n  " + BLOCK.replaceAll("\n", "\n  "));
    expect(ink()).toBeNull();
  });

  test("a code block that is still open above a drawing does not take it", () => {
    for (const above of ["```", "~~~", "```js\nlet a;", "````"]) {
      const view = open(`${above}\n\n${BLOCK}\n\nthere\n\n\`\`\`js\nb\n\`\`\``);
      expect(ink(), above).not.toBeNull();
      expect(view.contentDOM.textContent).not.toContain("v1 384");
      // And it stays guarded.
      view.dispatch({ changes: { from: text().indexOf("v1 384") + 8, insert: "x" }, userEvent: "input.type" });
      expect(text()).toContain(BLOCK);
      editor.destroy();
    }
  });

  test("a rule on the first line, which starts properties, does not take a drawing", () => {
    for (const doc of [`---\n\n${BLOCK}\n\nthere`, `---\n\n${BLOCK}\n\n---\n\nthere`]) {
      const view = open(doc, { cursor: doc.length });
      expect(ink(), doc).not.toBeNull();
      expect(view.contentDOM.textContent).not.toContain("v1 384");
      editor.destroy();
    }
  });

  test("a tap offers Edit, Turn into text and Delete, and a second tap ends that", () => {
    open(`Hi\n\n${BLOCK}\n\nthere`);
    expect(action("Edit")).toBeUndefined();
    tap(ink().querySelector("svg")!);
    expect([...ink().querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Edit", "Turn into text", "Delete"]);
    expect(ink().classList.contains("pc-ink-on")).toBe(true);
    tap(ink().querySelector("svg")!);
    expect(action("Edit")).toBeUndefined();
  });

  test("a tap elsewhere ends the choice", () => {
    const view = open(`Hi\n\n${BLOCK}\n\nthere`);
    tap(ink().querySelector("svg")!);
    view.contentDOM.querySelector(".cm-line")!.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    expect(action("Edit")).toBeUndefined();
  });

  test("only one drawing is chosen at a time", () => {
    open(`${BLOCK}\n\n${inkBlock(other)}\n`);
    const [a, b] = document.querySelectorAll(".pc-ink svg");
    tap(a);
    tap(b);
    expect([...document.querySelectorAll(".pc-ink")].map((el) => el.classList.contains("pc-ink-on"))).toEqual([false, true]);
  });

  test("Edit and Turn into text name the drawing that was tapped", () => {
    open(`Hi\n\n${BLOCK}\n\nthere`);
    tap(ink().querySelector("svg")!);
    action("Edit")!.click();
    action("Turn into text")!.click();
    const range = { from: 4, to: 4 + BLOCK.length, data: inkData(drawing) };
    expect(edited).toEqual([expect.objectContaining(range)]);
    expect(texted).toEqual([expect.objectContaining(range)]);
  });

  test("Delete takes the drawing and its empty line out, and undo brings it back", () => {
    const doc = `Hi\n\n${BLOCK}\n\nthere`;
    const view = open(doc);
    tap(ink().querySelector("svg")!);
    action("Delete")!.click();
    expect(text()).toBe("Hi\n\nthere");
    undo(view);
    expect(text()).toBe(doc);
  });

  test("Backspace after a drawing first chooses it, then removes it", () => {
    const doc = `Hi\n\n${BLOCK}\nthere`;
    const view = open(doc, { cursor: 4 + BLOCK.length + 1 });
    press(view, "Backspace");
    expect(text()).toBe(doc);
    expect(ink().classList.contains("pc-ink-on")).toBe(true);
    press(view, "Backspace");
    expect(text()).toBe("Hi\n\nthere");
  });

  test("Delete before a drawing first chooses it, then removes it", () => {
    const doc = `Hi\n${BLOCK}\n\nthere`;
    const view = open(doc, { cursor: 2 });
    press(view, "Delete");
    expect(text()).toBe(doc);
    press(view, "Delete");
    expect(text()).toBe("Hi\n\nthere");
  });

  test("Backspace elsewhere does what it always did", () => {
    const view = open(`Hi\n\n${BLOCK}\n\nthere`, { cursor: 2 });
    press(view, "Backspace");
    expect(text().startsWith("H\n")).toBe(true);
  });

  test("text typed or pasted at the edge of a drawing goes on a line of its own", () => {
    const doc = `Hi\n\n${BLOCK}\n\nthere`;
    const view = open(doc);
    const to = 4 + BLOCK.length;
    view.dispatch({ changes: { from: to, insert: "x" }, selection: { anchor: to + 1 }, userEvent: "input.type" });
    expect(text()).toBe(`Hi\n\n${BLOCK}\nx\n\nthere`);
    expect(head()).toBe(to + 2);
    view.dispatch({ changes: { from: 4, insert: "y" }, userEvent: "input.paste" });
    expect(text()).toBe(`Hi\n\ny\n${BLOCK}\nx\n\nthere`);
    expect(document.querySelectorAll(".pc-ink").length).toBe(1);
  });

  test("deleting the line breaks around a drawing never joins text to its fences", () => {
    const view = open(`Hi\n${BLOCK}\nthere`);
    view.dispatch({ changes: { from: 0, to: 3 }, userEvent: "delete" });
    view.dispatch({ changes: { from: 0, insert: "New" }, userEvent: "input.type" });
    expect(text()).toBe(`New\n${BLOCK}\nthere`);
    const to = 4 + BLOCK.length;
    view.dispatch({ changes: { from: to, to: to + 1 }, userEvent: "delete.backward" });
    expect(text()).toBe(`New\n${BLOCK}\nthere`);
  });

  test("a change that would cut a drawing in two does not happen; one that takes all of it does", () => {
    const doc = `Hi\n\n${BLOCK}\n\nthere`;
    const view = open(doc);
    view.dispatch({ changes: { from: 0, to: 25 }, userEvent: "delete.selection" });
    expect(text()).toBe(doc);
    view.dispatch({ changes: { from: 0, to: doc.length }, userEvent: "delete.selection" });
    expect(text()).toBe("");
    undo(view);
    expect(text()).toBe(doc);
    redo(view);
    expect(text()).toBe("");
  });

  test("in a very long note a drawing far below the screen is just as safe", () => {
    const long = `${"A long line of a note that goes on and on.\n\n".repeat(12000)}`;
    const view = open(`${long}${BLOCK}\n\nend`);
    const at = text().indexOf("v1 384");
    view.dispatch({ changes: { from: at + 8, insert: "x" }, userEvent: "input.type" });
    openFind(view);
    view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search: "a", replace: "o" })) });
    replaceAll(view);
    expect(text()).toContain("o long line of o note thot goes on ond on.");
    expect(text()).toContain(BLOCK);
  });

  test("formatting a selection with a drawing in it formats the text and passes over the drawing", () => {
    const view = open(`one\n\n${BLOCK}\n\ntwo`);
    const all = () => view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
    all();
    toggleBullet(view);
    expect(text()).toBe(`- one\n\n${BLOCK}\n\n- two`);
    undo(view);
    expect(text()).toBe(`one\n\n${BLOCK}\n\ntwo`);
    all();
    toggleBold(view);
    expect(text()).toBe(`**one**\n\n${BLOCK}\n\n**two**`);
  });

  test("a link made of a selection that ends at a drawing does not take the drawing into it", () => {
    for (const doc of [`one two\n\n${BLOCK}`, `one two\n\n${BLOCK}\n\n${BLOCK}`, `${BLOCK}\n\none two`]) {
      const view = open(doc);
      view.dispatch({ selection: doc.startsWith("one") ? { anchor: 4, head: doc.length } : { anchor: 0, head: doc.length - 4 } });
      insertLink(view);
      expect(text()).toBe(doc);
      // Text put in its place is another matter, also when it comes with a drawing.
      view.dispatch({ changes: { from: 0, to: doc.length, insert: `new\n\n${BLOCK}\n` }, userEvent: "input.paste" });
      expect(text()).toBe(`new\n\n${BLOCK}\n`);
      editor.destroy();
    }
  });

  test("the cursor steps over a drawing and never rests against its fences", () => {
    const view = open(`Hi\n\n${BLOCK}\n\nthere`, { cursor: 3 });
    const move = (anchor: number) => view.dispatch({ selection: { anchor }, userEvent: "select" });
    const from = 4, to = 4 + BLOCK.length;
    move(from);
    expect(head()).toBe(to + 1);
    move(to);
    expect(head()).toBe(from - 1);
    move(to + 4);
    move(from);
    expect(head()).toBe(from - 1);
    view.dispatch({ selection: EditorSelection.single(0, to) });
    expect(view.state.selection.main.to).toBe(to);
  });

  test("a drawing this version cannot read says so, and can only be deleted", () => {
    const strange = "```handwriting\nv9 384 something new\n```";
    open(`Hi\n\n${strange}\n\nthere`);
    expect(ink().textContent).toContain("This drawing cannot be shown");
    tap(ink().firstElementChild!);
    expect([...ink().querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Delete"]);
    expect(text()).toContain(strange);
  });

  test("a read-only note shows its drawings without actions", () => {
    open(`Hi\n\n${BLOCK}`, { readOnly: true });
    tap(ink().querySelector("svg")!);
    expect(ink().querySelector("button")).toBeNull();
  });

  test("typing elsewhere keeps the drawing's own element", () => {
    const view = open(`Hi\n\n${BLOCK}\n\nthere`);
    const before = ink();
    view.dispatch({ changes: { from: 2, insert: "!" }, userEvent: "input.type" });
    expect(ink()).toBe(before);
  });
});

describe("in the source view", () => {
  test("the data is folded to one short line, and a tap unfolds it", () => {
    const big: Drawing = { width: 384, strokes: Array.from({ length: 900 }, (_, i) => [{ x: i % 384, y: i, p: 128 }]) };
    const view = open(`Hi\n\n${inkBlock(big)}\n`, { mode: "source" });
    expect(view.contentDOM.textContent).toContain("```handwriting");
    expect(document.querySelector(".pc-ink-fold")?.textContent).toBe(`Handwriting, ${Math.round(inkData(big).length / 1024)} KB`);
    expect(view.contentDOM.textContent).not.toContain("v1 384");
    tap(document.querySelector(".pc-ink-fold")!);
    expect(view.contentDOM.textContent).toContain("v1 384");
    expect(text()).toBe(`Hi\n\n${inkBlock(big)}\n`);
  });
  test("one Backspace after the folded data chooses it, and only the next one removes it", () => {
    const long: Drawing = { width: 384, strokes: Array.from({ length: 30 }, (_, i) => [{ x: i, y: 2, p: 128 }, { x: i, y: 90, p: 128 }]) };
    const doc = `Hi\n\n${inkBlock(long)}\n\nthere`;
    const view = open(doc, { mode: "source" });
    const from = doc.indexOf("v1 384");
    const to = doc.indexOf("\n", from);
    view.dispatch({ selection: { anchor: to } });
    press(view, "Backspace");
    expect(text()).toBe(doc);
    expect([view.state.selection.main.from, view.state.selection.main.to]).toEqual([from, to]);
    press(view, "Backspace");
    expect(text()).not.toContain("v1 384");
    undo(view);
    view.dispatch({ selection: { anchor: from } });
    press(view, "Delete");
    expect(text()).toBe(doc);
  });

  test("going back to the formatted view draws it", () => {
    open(`Hi\n\n${BLOCK}\n`, { mode: "source" });
    expect(ink()).toBeNull();
    editor.setMode("formatted");
    expect(ink()).not.toBeNull();
  });
});

describe("changes", () => {
  const apply = (doc: string, cursor: number, change: (view: EditorView) => Parameters<EditorView["dispatch"]>[0]) => {
    const view = open(doc, { cursor });
    view.dispatch(change(view) as never);
    return text();
  };
  const insert = (spec: string) => {
    const at = spec.indexOf("^");
    return apply(spec.slice(0, at) + spec.slice(at + 1), at, (view) => insertInk(view.state, drawing)).replace(BLOCK, "INK");
  };

  test("a new drawing goes after the block the cursor is in", () => {
    expect(insert("one^\ntwo\n\nthree")).toBe("one\ntwo\n\nINK\n\nthree");
    expect(insert("# He^ad\ntext")).toBe("# Head\n\nINK\n\ntext");
    expect(insert("- a^\n- b\n\n  c\n\ntext")).toBe("- a\n- b\n\n  c\n\nINK\n\ntext");
    expect(insert("| a | b |\n| - | - |\n| 1^ | 2 |\n\ny")).toBe("| a | b |\n| - | - |\n| 1 | 2 |\n\nINK\n\ny");
    expect(insert("> q^\n> r\n\nx")).toBe("> q\n> r\n\nINK\n\nx");
    expect(insert("---\na: ^1\n---\n\n# T")).toBe("---\na: 1\n---\n\nINK\n\n# T");
    expect(insert("```\ncode^\n```\nx")).toBe("```\ncode\n```\n\nINK\n\nx");
    expect(insert("end^")).toBe("end\n\nINK\n");
    expect(insert("end^\n")).toBe("end\n\nINK\n");
  });
  test("on an empty line it takes that line's place", () => {
    expect(insert("^")).toBe("INK\n");
    expect(insert("one\n^\ntwo")).toBe("one\n\nINK\n\ntwo");
    expect(insert("one\n\n^\n\ntwo")).toBe("one\n\nINK\n\ntwo");
    expect(insert("one\n\n^")).toBe("one\n\nINK\n");
  });
  test("it does not disappear into code that was never closed", () => {
    expect(insert("text\n\n```\nco^de")).toBe("text\n\nINK\n\n```\ncode");
  });
  test("afterwards the cursor is on the line below it, and one undo takes it out", () => {
    const view = open("one\n\ntwo", { cursor: 1 });
    view.dispatch({ changes: { from: 3, insert: "!" }, userEvent: "input.type" });
    view.dispatch(insertInk(view.state, drawing));
    expect(head()).toBe(6 + BLOCK.length + 1);
    view.dispatch({ changes: { from: 0, insert: "?" }, userEvent: "input.type" });
    undo(view);
    expect(text()).toBe(`one!\n\n${BLOCK}\n\ntwo`);
    undo(view);
    expect(text()).toBe("one!\n\ntwo");
  });
  test("changing a drawing rewrites its data only", () => {
    const doc = `Hi\n\n${BLOCK}\n\nthere`;
    expect(apply(doc, 0, (view) => replaceInk(view.state, inkBlocks(view.state)[0], other))).toBe(`Hi\n\n${inkBlock(other)}\n\nthere`);
  });
  test("text goes under the drawing and leaves older text alone", () => {
    const doc = `Hi\n\n${BLOCK}\n\nolder`;
    expect(apply(doc, 0, (view) => insertInkText(view.state, inkBlocks(view.state)[0], "one\ntwo"))).toBe(`Hi\n\n${BLOCK}\n\none\ntwo\n\nolder`);
    expect(apply(BLOCK, 0, (view) => insertInkText(view.state, inkBlocks(view.state)[0], "one"))).toBe(`${BLOCK}\n\none`);
    expect(apply(`${BLOCK}\nnext`, 0, (view) => insertInkText(view.state, inkBlocks(view.state)[0], "one"))).toBe(`${BLOCK}\n\none\n\nnext`);
  });
  test("composeInk gives the note with the drawing in it, without changing the note", () => {
    const view = open("one", { cursor: 3 });
    expect(composeInk(view.state, null, drawing)).toBe(`one\n\n${BLOCK}\n`);
    expect(composeInk(view.state, null, null)).toBe("one");
    expect(text()).toBe("one");
  });
});

describe("the rest of the app leaves the data out", () => {
  // "gK" is somewhere in the data; the note has it once in its text.
  const word = inkData(drawing).split(" ")[2].slice(0, 2);
  test("find and replace", () => {
    const doc = `a ${word} b\n\n${BLOCK}\n`;
    const view = open(doc);
    view.dispatch({ selection: { anchor: 2, head: 2 + word.length } });
    openFind(view);
    expect(document.querySelector(".pc-find-count")!.textContent).toBe("1 of 1");
    const input = document.querySelector<HTMLInputElement>(".pc-find-input")!;
    input.value = "handwriting";
    input.dispatchEvent(new Event("input"));
    expect(document.querySelector(".pc-find-count")!.textContent).toBe("No matches");
    view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search: "v1", literal: true })) });
    expect(getSearchQuery(view.state).getCursor(view.state).next().done).toBe(true);
  });
  test("the word count", () => {
    const view = open(`one two\n\n${BLOCK}\n\nthree`);
    expect(outline(view, () => {}).textContent).toContain("3 words");
  });
  test("the text of a draft", () => {
    const shown = draftText("A.md", `Hi\n\n${BLOCK}\n`, { copy() {}, remove() {} });
    expect(shown.querySelector(".pc-draft-text")!.textContent).toBe("Hi\n\n[Handwriting]\n");
  });
});
