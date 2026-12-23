import { ensureSyntaxTree, syntaxTreeAvailable } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { blockField, blockPreview, parseTable, propertyNames, renderInline } from "../src/editor/blocks";
import { createEditor, markdownLanguage } from "../src/editor/setup";
import { describe_ } from "./helpers/decos";

function stateWith(doc: string, cursor: number) {
  const state = EditorState.create({ doc, selection: { anchor: cursor }, extensions: [markdownLanguage(), blockPreview({ marks: "hide" })] });
  // On a busy worker CodeMirror can stop parsing before it reaches the table. These fixtures
  // have no mounted view to finish the parse in the background and publish the new tree.
  if (syntaxTreeAvailable(state, doc.length)) return state;
  ensureSyntaxTree(state, doc.length, 5000);
  return state.update({}).state;
}
const blockDecos = (doc: string, cursor: number) => describe_(stateWith(doc, cursor).field(blockField));
const textOf = (fragment: DocumentFragment) => {
  const div = document.createElement("div");
  div.append(fragment);
  return div.textContent;
};

test("parseTable reads header, alignment and rows", () => {
  expect(parseTable("| Post | Channel |\n| :-- | --: |\n| Launch thread | X |\n| a \\| b | |")).toEqual({
    header: ["Post", "Channel"],
    align: ["left", "right"],
    rows: [
      ["Launch thread", "X"],
      ["a | b", ""],
    ],
  });
});

test("parseTable pads short rows and reads centre and default alignment", () => {
  expect(parseTable("a | b | c\n:-: | --- | -\n1")).toEqual({ header: ["a", "b", "c"], align: ["center", null, null], rows: [["1", "", ""]] });
});

test("propertyNames finds the top-level keys only", () => {
  expect(propertyNames("---\ntype: review\ntags:\n  - a\n  - b\nweek: 46\n---")).toEqual(["type", "tags", "week"]);
});

test("table is replaced when the cursor is outside and shown when inside", () => {
  const doc = "x\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\ny";
  expect(blockDecos(doc, 0)).toContain("block.table@3-32");
  expect(blockDecos(doc, 6)).toEqual([]);
});

test("frontmatter collapses to a properties widget", () => {
  expect(blockDecos("---\na: 1\n---\n\n# T", 14)).toContain("block.properties@0-12");
  expect(blockDecos("---\na: 1\n---\n\n# T", 5)).toEqual([]);
});

test("renderInline keeps unknown syntax verbatim", () => {
  expect(textOf(renderInline("**b** <x> [[A|c]]"))).toBe("b <x> c");
});

test("renderInline styles bold, italic, code and links", () => {
  const div = document.createElement("div");
  div.append(renderInline("**b** *i* `c` [t](https://e.com) [[W]]"));
  expect(div.querySelector("strong")!.textContent).toBe("b");
  expect(div.querySelector("em")!.textContent).toBe("i");
  expect(div.querySelector("code")!.textContent).toBe("c");
  expect(div.querySelector(".pc-link")!.textContent).toBe("t");
  expect(div.querySelector(".pc-wikilink")!.textContent).toBe("W");
});

test("the rendered table has the cells of the source and a tap reveals the source", () => {
  const doc = "x\n\n| Post | Status |\n| - | - |\n| **Launch** | Draft |\n\ny";
  const view = new EditorView({ parent: document.body, state: stateWith(doc, 0) });
  const table = view.dom.querySelector("table.pc-table")!;
  expect([...table.querySelectorAll("th")].map((c) => c.textContent)).toEqual(["Post", "Status"]);
  expect([...table.querySelectorAll("td")].map((c) => c.textContent)).toEqual(["Launch", "Draft"]);
  table.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
  expect(view.state.selection.main.head).toBeGreaterThanOrEqual(3);
  expect(view.state.selection.main.head).toBeLessThan(doc.indexOf("\n\ny"));
  expect(view.dom.querySelector("table.pc-table")).toBeNull();
  view.destroy();
});

test("the properties widget counts and names its keys", () => {
  const view = new EditorView({ parent: document.body, state: stateWith("---\na: 1\nb: 2\n---\n\ntext", 20) });
  expect(view.dom.querySelector(".pc-props b")!.textContent).toBe("2 properties");
  expect(view.dom.querySelector(".pc-props-names")!.textContent).toBe("a, b");
  view.destroy();
  const one = new EditorView({ parent: document.body, state: stateWith("---\na: 1\n---\n\ntext", 15) });
  expect(one.dom.querySelector(".pc-props b")!.textContent).toBe("1 property");
  one.destroy();
});

test("a note opens with its properties collapsed, although the cursor starts inside them", async () => {
  const { focusField, setFocused } = await import("../src/editor/reveal");
  const idle = EditorState.create({ doc: "---\na: 1\n---\n\n# T", extensions: [markdownLanguage(), focusField, blockPreview({ marks: "hide" })] });
  expect(describe_(idle.field(blockField))).toContain("block.properties@0-12");
  const focused = idle.update({ effects: setFocused.of(true) }).state;
  expect(describe_(focused.field(blockField))).toEqual([]);
});

test("a note that ends in a code block nobody has closed opens", () => {
  for (const doc of ["```\n", "Hello\n\n```\n", "Hello\n\n```js\n"]) {
    for (const cursor of [0, doc.length]) {
      const editor = createEditor({ parent: document.body, doc, mode: "formatted", readOnly: false, cursor, onChange() {}, onOpenUrl() {} });
      expect(editor.getText()).toBe(doc);
      editor.destroy();
    }
  }
});
