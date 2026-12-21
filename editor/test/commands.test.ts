import {
  continueList, cycleHeading, deleteHiddenMarkBackward, indentItem, insertLink, outdentItem, toggleBold, toggleBullet, toggleCode, toggleItalic,
  toggleNumbered, toggleQuote, toggleStrike, toggleTaskItem,
} from "../src/editor/commands";
import { runScopeHandlers } from "@codemirror/view";
import { createEditor } from "../src/editor/setup";
import { createToolbar } from "../src/ui/toolbar";
import { run } from "./helpers/run";

test("cycleHeading walks the levels", () => {
  expect(run(cycleHeading, "ti|tle")).toBe("# ti|tle");
  expect(run(cycleHeading, "# ti|tle")).toBe("## ti|tle");
  expect(run(cycleHeading, "## ti|tle")).toBe("### ti|tle");
  expect(run(cycleHeading, "### ti|tle")).toBe("ti|tle");
});

test("toggleBold wraps, unwraps and opens an empty pair", () => {
  expect(run(toggleBold, "a ⟦b⟧ c")).toBe("a **⟦b⟧** c");
  expect(run(toggleBold, "a **b|** c")).toBe("a b| c");
  expect(run(toggleBold, "a | c")).toBe("a **|** c");
});

test("toggleItalic wraps and unwraps with one asterisk", () => {
  expect(run(toggleItalic, "a ⟦b⟧ c")).toBe("a *⟦b⟧* c");
  expect(run(toggleItalic, "a *b|* c")).toBe("a b| c");
});

test("toggleCode wraps and unwraps with one backtick", () => {
  expect(run(toggleCode, "run ⟦npm test⟧ now")).toBe("run `⟦npm test⟧` now");
  expect(run(toggleCode, "run `npm| test` now")).toBe("run npm| test now");
  expect(run(toggleCode, "run | now")).toBe("run `|` now");
});

test("toggleStrike wraps and unwraps with two tildes", () => {
  expect(run(toggleStrike, "a ⟦b⟧ c")).toBe("a ~~⟦b⟧~~ c");
  expect(run(toggleStrike, "a ~~b|~~ c")).toBe("a b| c");
});

test("toggleQuote turns every selected line into a quote and back", () => {
  expect(run(toggleQuote, "sa|id")).toBe("> sa|id");
  expect(run(toggleQuote, "> sa|id")).toBe("sa|id");
  expect(run(toggleQuote, ">sa|id")).toBe("sa|id");
  expect(run(toggleQuote, "on⟦e\ntw⟧o")).toBe("> on⟦e\n> tw⟧o");
  expect(run(toggleQuote, "> on⟦e\n> tw⟧o")).toBe("on⟦e\ntw⟧o");
});

test("toggleQuote quotes all the lines when only some of them are quotes already", () => {
  expect(run(toggleQuote, "> on⟦e\ntw⟧o")).toBe("> on⟦e\n> tw⟧o");
});

test("insertLink makes a link of the selected words and waits for the address", () => {
  expect(run(insertLink, "see ⟦the docs⟧ now")).toBe("see [the docs](|) now");
});

test("insertLink makes a link to a selected address and waits for the words", () => {
  expect(run(insertLink, "see ⟦https://example.com/a?b=1⟧ now")).toBe("see [|](https://example.com/a?b=1) now");
});

test("insertLink without a selection opens an empty link with the cursor on the words", () => {
  expect(run(insertLink, "see | now")).toBe("see [|]() now");
});

test("toggleTaskItem moves between paragraph, bullet and task", () => {
  expect(run(toggleTaskItem, "bu|y")).toBe("- [ ] bu|y");
  expect(run(toggleTaskItem, "- bu|y")).toBe("- [ ] bu|y");
  expect(run(toggleTaskItem, "- [x] bu|y")).toBe("- bu|y");
});

test("toggleBullet and toggleNumbered switch a paragraph to a list item and back", () => {
  expect(run(toggleBullet, "bu|y")).toBe("- bu|y");
  expect(run(toggleBullet, "- bu|y")).toBe("bu|y");
  expect(run(toggleNumbered, "bu|y")).toBe("1. bu|y");
  expect(run(toggleNumbered, "1. bu|y")).toBe("bu|y");
});

test("italic on a bold word keeps it bold, and bold on an italic word keeps it italic", () => {
  expect(run(toggleItalic, "a **⟦b⟧** c")).toBe("a ***⟦b⟧*** c");
  expect(run(toggleBold, "a *⟦b⟧* c")).toBe("a ***⟦b⟧*** c");
  expect(run(toggleItalic, "a ***⟦b⟧*** c")).toBe("a **⟦b⟧** c");
  expect(run(toggleBold, "a ***⟦b⟧*** c")).toBe("a *⟦b⟧* c");
});

test("marks that are part of the selection are taken off, not doubled", () => {
  expect(run(toggleBold, "a ⟦**b**⟧ c")).toBe("a ⟦b⟧ c");
  expect(run(toggleCode, "a ⟦`b`⟧ c")).toBe("a ⟦b⟧ c");
  expect(run(toggleItalic, "a ⟦**b**⟧ c")).toBe("a *⟦**b**⟧* c");
});

test("a selection that holds several marked words becomes one marked stretch, and never loses half a pair", () => {
  expect(run(toggleBold, "⟦**a** and **b**⟧")).toBe("**⟦a and b⟧**");
  expect(run(toggleItalic, "⟦*a* and *b*⟧")).toBe("*⟦a and b⟧*");
  expect(run(toggleCode, "⟦`a` or `b`⟧")).toBe("`⟦a or b⟧`");
  expect(run(toggleStrike, "⟦~~a~~ or ~~b~~⟧")).toBe("~~⟦a or b⟧~~");
  expect(run(toggleBold, "⟦see **b** there⟧")).toBe("**⟦see b there⟧**");
  expect(run(toggleItalic, "⟦**a** and *b*⟧")).toBe("*⟦**a** and b⟧*");
});

test("marks written with underscores come off too", () => {
  expect(run(toggleItalic, "a ⟦_b_⟧ c")).toBe("a ⟦b⟧ c");
  expect(run(toggleBold, "a __⟦b⟧__ c")).toBe("a ⟦b⟧ c");
});

test("the mark of a list item, heading or quote stays outside the inline marks", () => {
  expect(run(toggleItalic, "⟦* see *note*⟧")).toBe("* *⟦see note⟧*");
  expect(run(toggleBold, "⟦- [ ] call Mara⟧")).toBe("- [ ] **⟦call Mara⟧**");
  expect(run(toggleBold, "⟦## Later⟧")).toBe("## **⟦Later⟧**");
  expect(run(toggleBold, "⟦> said⟧")).toBe("> **⟦said⟧**");
});

test("several lines are marked one by one, because a mark cannot reach over the end of an item", () => {
  expect(run(toggleBold, "⟦- one\n- two⟧")).toBe("- **⟦one**\n- **two⟧**");
  expect(run(toggleBold, "- **⟦one**\n- **two⟧**")).toBe("- ⟦one\n- two⟧");
  expect(run(toggleBold, "⟦- **one**\n- two⟧")).toBe("- **⟦one**\n- **two⟧**");
  expect(run(toggleBold, "⟦one\n\ntwo⟧")).toBe("**⟦one**\n\n**two⟧**");
  expect(run(toggleBold, "⟦**one\ntwo**⟧")).toBe("⟦one\ntwo⟧");
});

test("spaces at the ends of a selection stay outside the marks, where Markdown needs them", () => {
  expect(run(toggleBold, "a⟦ b ⟧c")).toBe("a **⟦b⟧** c");
  expect(run(toggleBold, "a⟦  ⟧c")).toBe("a⟦  ⟧c");
});

test("numbering several lines counts them, and goes on from the list above", () => {
  expect(run(toggleNumbered, "⟦a\nb\nc⟧")).toBe("1. ⟦a\n2. b\n3. c⟧");
  expect(run(toggleNumbered, "1. a\n2. b\nc|")).toBe("1. a\n2. b\n3. c|");
});

test("a list button makes all the selected lines items before it takes any back", () => {
  expect(run(toggleBullet, "⟦- a\nb⟧")).toBe("⟦- a\n- b⟧");
  expect(run(toggleNumbered, "⟦1. a\nb⟧")).toBe("⟦1. a\n2. b⟧");
  expect(run(toggleTaskItem, "⟦- [x] a\nb⟧")).toBe("⟦- [x] a\n- [ ] b⟧");
});

test("empty lines between selected paragraphs do not become items or headings", () => {
  expect(run(toggleBullet, "⟦a\n\nb⟧")).toBe("- ⟦a\n\n- b⟧");
  expect(run(cycleHeading, "⟦a\n\nb⟧")).toBe("# ⟦a\n\n# b⟧");
  expect(run(toggleBullet, "a\n|\nb")).toBe("a\n- |\nb");
});

test("indent puts an item inside the one above it, whatever the width of its mark", () => {
  expect(run(indentItem, "- a\n- b|")).toBe("- a\n  - b|");
  expect(run(indentItem, "1. a\n2. b|")).toBe("1. a\n   2. b|");
  expect(run(indentItem, "1. a\n- b|")).toBe("1. a\n   - b|");
  expect(run(indentItem, "10. a\n11. b|")).toBe("10. a\n    11. b|");
  expect(run(indentItem, "- a\n  - b\n- c|")).toBe("- a\n  - b\n  - c|");
  expect(run(indentItem, "- a\n⟦- b\n  - c⟧")).toBe("- a\n  ⟦- b\n    - c⟧");
});

test("a list indented with tabs goes on with tabs", () => {
  expect(run(indentItem, "- a\n\t- b\n- c|")).toBe("- a\n\t- b\n\t- c|");
  expect(run(outdentItem, "- a\n\t- b\n\t\t- c|")).toBe("- a\n\t- b\n\t- c|");
});

test("outdent goes back to the level of the parent", () => {
  expect(run(outdentItem, "1. a\n   - b|")).toBe("1. a\n- b|");
  expect(run(outdentItem, "- a\n  - b\n    - c|")).toBe("- a\n  - b\n  - c|");
});

test("indent and outdent move list lines by two spaces", () => {
  expect(run(indentItem, "- a|")).toBe("  - a|");
  expect(run(outdentItem, "  - a|")).toBe("- a|");
  expect(run(outdentItem, "- a|")).toBe("- a|");
});

test("backspace at the start of a heading removes the hidden mark", () => {
  expect(run(deleteHiddenMarkBackward, "## |Title")).toBe("|Title");
  expect(run(deleteHiddenMarkBackward, "> |said")).toBe("|said");
  expect(run(deleteHiddenMarkBackward, "## Ti|tle")).toBe("## Ti|tle");
});

test("enter on an empty item ends the list", () => {
  expect(run(continueList, "- [ ] a\n- [ ] |")).toBe("- [ ] a\n|");
  expect(run(continueList, "- a\n- |")).toBe("- a\n|");
  expect(run(continueList, "1. a\n2. |")).toBe("1. a\n|");
});

test("enter inside an item starts a new one, unchecked for tasks", () => {
  expect(run(continueList, "- [x] a|")).toBe("- [x] a\n- [ ] |");
  expect(run(continueList, "- a|")).toBe("- a\n- |");
});

test("enter in a paragraph is a plain line break", () => {
  expect(run(continueList, "ab|c")).toBe("ab\n|c");
});

test("the toolbar acts on a tap, not on the start of a touch, and keeps the focus in the editor", () => {
  const ed = createEditor({ parent: document.body, doc: "word", mode: "formatted", readOnly: false, onChange() {}, onOpenUrl() {} });
  const bar = createToolbar({ editor: ed });
  const labels = [...bar.querySelectorAll("button")].map((b) => b.getAttribute("aria-label"));
  expect(labels).toEqual([
    "Heading", "Bold", "Italic", "Checkbox", "Bullet list", "Numbered list", "Indent", "Outdent", "Link", "Quote", "Code", "Strikethrough", "Undo", "Redo",
  ]);
  const heading = bar.querySelector('button[aria-label="Heading"]') as HTMLButtonElement;
  const down = new Event("pointerdown", { bubbles: true, cancelable: true });
  heading.dispatchEvent(down);
  expect(down.defaultPrevented).toBe(true);
  expect(ed.getText()).toBe("word"); // a swipe along the bar starts like this and must not format anything
  heading.click();
  expect(ed.getText()).toBe("# word");
  (bar.querySelector('button[aria-label="Undo"]') as HTMLButtonElement).click();
  expect(ed.getText()).toBe("word");
  ed.destroy();
});

function press(ed: ReturnType<typeof createEditor>, key: string) {
  return runScopeHandlers(ed.view, new KeyboardEvent("keydown", { key }), "editor");
}

test("the Enter key ends an empty item in the real editor", () => {
  const ed = createEditor({ parent: document.body, doc: "- [ ] a\n- [ ] ", mode: "formatted", readOnly: false, onChange() {}, onOpenUrl() {} });
  ed.view.dispatch({ selection: { anchor: ed.getText().length } });
  expect(press(ed, "Enter")).toBe(true);
  expect(ed.getText()).toBe("- [ ] a\n");
  ed.destroy();
});

test("the Backspace key removes a hidden heading mark in Formatted view and one character in Source view", () => {
  const formatted = createEditor({ parent: document.body, doc: "## Title", mode: "formatted", readOnly: false, onChange() {}, onOpenUrl() {} });
  formatted.view.dispatch({ selection: { anchor: 3 } });
  press(formatted, "Backspace");
  expect(formatted.getText()).toBe("Title");
  formatted.destroy();
  const source = createEditor({ parent: document.body, doc: "## Title", mode: "source", readOnly: false, onChange() {}, onOpenUrl() {} });
  source.view.dispatch({ selection: { anchor: 3 } });
  press(source, "Backspace");
  expect(source.getText()).toBe("##Title");
  source.destroy();
});

function chord(ed: ReturnType<typeof createEditor>, key: string, mods: KeyboardEventInit = { ctrlKey: true }) {
  return runScopeHandlers(ed.view, new KeyboardEvent("keydown", { key, ...mods }), "editor");
}

function withSelection(doc: string, from: number, to: number, over: Partial<Parameters<typeof createEditor>[0]> = {}) {
  const ed = createEditor({ parent: document.body, doc, mode: "source", readOnly: false, onChange() {}, onOpenUrl() {}, ...over });
  ed.view.dispatch({ selection: { anchor: from, head: to } });
  return ed;
}

test.each([
  ["b", {}, "a **b** c"],
  ["i", {}, "a *b* c"],
  ["e", {}, "a `b` c"],
  ["k", {}, "a [b]() c"],
  // What a real keyboard sends for Ctrl+Shift+X: the capital letter, with its key code.
  ["X", { shiftKey: true, keyCode: 88 }, "a ~~b~~ c"],
])("Ctrl+%s formats the selection from a hardware keyboard", (key, mods, want) => {
  const ed = withSelection("a b c", 2, 3);
  expect(chord(ed, key, { ctrlKey: true, ...mods })).toBe(true);
  expect(ed.getText()).toBe(want);
  ed.destroy();
});

test("Tab and Shift+Tab move a list item in and out", () => {
  const ed = withSelection("- a", 3, 3);
  chord(ed, "Tab", {});
  expect(ed.getText()).toBe("  - a");
  chord(ed, "Tab", { shiftKey: true });
  expect(ed.getText()).toBe("- a");
  ed.destroy();
});

test("the Markdown shortcuts stay out of files that are not Markdown", () => {
  const ed = withSelection("<p>b</p>", 3, 4, { kind: "html" });
  chord(ed, "b");
  chord(ed, "k");
  expect(ed.getText()).toBe("<p>b</p>");
  ed.destroy();
});
