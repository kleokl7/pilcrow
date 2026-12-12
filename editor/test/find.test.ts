import { searchPanelOpen } from "@codemirror/search";
import { runScopeHandlers } from "@codemirror/view";
import { closeFind, openFind } from "../src/editor/find";
import { createEditor } from "../src/editor/setup";

function setup(doc: string, over: Partial<Parameters<typeof createEditor>[0]> = {}, select?: [number, number]) {
  const ed = createEditor({ parent: document.body, doc, mode: "source", readOnly: false, onChange() {}, onOpenUrl() {}, ...over });
  if (select) ed.view.dispatch({ selection: { anchor: select[0], head: select[1] } });
  openFind(ed.view);
  const bar = ed.view.dom.querySelector(".pc-find") as HTMLElement;
  const field = (label: string) => bar.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement;
  const button = (label: string) =>
    [...bar.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === label || b.textContent === label) as HTMLButtonElement;
  const type = (input: HTMLInputElement, value: string) => {
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const find = (word: string) => type(field("Find"), word);
  const key = (input: HTMLInputElement, init: KeyboardEventInit) => input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
  const count = () => bar.querySelector(".pc-find-count")!.textContent;
  const selected = () => [ed.view.state.selection.main.from, ed.view.state.selection.main.to];
  return { ed, bar, field, button, type, find, key, count, selected };
}

test("typing a word selects its first match and counts them all, whatever their case", () => {
  const f = setup("tea and tea and Tea");
  f.find("tea");
  expect(f.selected()).toEqual([0, 3]);
  expect(f.count()).toBe("1 of 3");
});

test("the search starts where the cursor is, not at the top of the note", () => {
  const f = setup("tea and tea and Tea", {}, [5, 5]);
  f.find("tea");
  expect(f.selected()).toEqual([8, 11]);
  expect(f.count()).toBe("2 of 3");
});

test("typing more letters stays on the match being typed while it still fits", () => {
  const f = setup("tea, team");
  f.find("te");
  expect(f.selected()).toEqual([0, 2]);
  f.find("tea");
  expect(f.selected()).toEqual([0, 3]);
  f.find("team");
  expect(f.selected()).toEqual([5, 9]);
  expect(f.count()).toBe("1 of 1");
});

test("next and previous walk the matches and wrap around", () => {
  const f = setup("tea and tea and Tea");
  f.find("tea");
  f.button("Next match").click();
  expect(f.selected()).toEqual([8, 11]);
  expect(f.count()).toBe("2 of 3");
  f.button("Next match").click();
  f.button("Next match").click();
  expect(f.selected()).toEqual([0, 3]);
  f.button("Previous match").click();
  expect(f.selected()).toEqual([16, 19]);
  expect(f.count()).toBe("3 of 3");
});

test("Enter goes to the next match and Shift+Enter back", () => {
  const f = setup("tea and tea");
  f.find("tea");
  f.key(f.field("Find"), { key: "Enter" });
  expect(f.selected()).toEqual([8, 11]);
  f.key(f.field("Find"), { key: "Enter", shiftKey: true });
  expect(f.selected()).toEqual([0, 3]);
});

test("a word that is not in the note says so and leaves the cursor where it was", () => {
  const f = setup("tea and tea", {}, [4, 4]);
  f.find("coffee");
  expect(f.count()).toBe("No matches");
  expect(f.selected()).toEqual([4, 4]);
  f.find("");
  expect(f.count()).toBe("");
});

test("the word is looked for as typed, not as a pattern", () => {
  const f = setup("a.c abc a.c");
  f.find("a.c");
  expect(f.count()).toBe("1 of 2");
});

test("opening find with a word selected looks for that word", () => {
  const f = setup("tea and tea and Tea", {}, [8, 11]);
  expect(f.field("Find").value).toBe("tea");
  expect(f.count()).toBe("2 of 3");
});

test("the replace row is closed until it is asked for", () => {
  const f = setup("tea");
  const row = f.bar.querySelector(".pc-find-replace") as HTMLElement;
  expect(row.hidden).toBe(true);
  f.button("Show replace").click();
  expect(row.hidden).toBe(false);
  expect(f.button("Show replace").getAttribute("aria-expanded")).toBe("true");
});

test("replace changes the selected match and moves to the next one", () => {
  const f = setup("tea and tea and Tea");
  f.find("tea");
  f.button("Show replace").click();
  f.type(f.field("Replace with"), "coffee");
  f.button("Replace").click();
  expect(f.ed.getText()).toBe("coffee and tea and Tea");
  expect(f.selected()).toEqual([11, 14]);
  expect(f.count()).toBe("1 of 2");
});

test("replace all changes every match", () => {
  const f = setup("tea and tea and Tea");
  f.find("tea");
  f.button("Show replace").click();
  f.type(f.field("Replace with"), "coffee");
  f.button("All").click();
  expect(f.ed.getText()).toBe("coffee and coffee and coffee");
  expect(f.count()).toBe("No matches");
});

test("a note that cannot be edited has no replace", () => {
  const f = setup("tea", { readOnly: true });
  expect(f.button("Show replace")).toBeUndefined();
  expect(f.bar.querySelector(".pc-find-replace")).toBeNull();
  f.find("tea");
  expect(f.count()).toBe("1 of 1");
});

test("the buttons keep the focus in the field, so the keyboard stays open", () => {
  const f = setup("tea and tea");
  const down = new Event("pointerdown", { bubbles: true, cancelable: true });
  f.button("Next match").dispatchEvent(down);
  expect(down.defaultPrevented).toBe(true);
});

test("the count follows the note as it is edited", () => {
  const f = setup("tea and tea");
  f.find("tea");
  f.ed.view.dispatch({ changes: { from: 11, insert: " and tea" } });
  expect(f.count()).toBe("1 of 3");
});

test("close takes the bar away, and Ctrl+F brings it back with the last word", () => {
  const f = setup("tea and tea");
  f.find("tea");
  f.button("Close find").click();
  expect(searchPanelOpen(f.ed.view.state)).toBe(false);
  expect(f.ed.view.dom.querySelector(".pc-find")).toBeNull();
  f.ed.view.dispatch({ selection: { anchor: 0 } });
  runScopeHandlers(f.ed.view, new KeyboardEvent("keydown", { key: "f", ctrlKey: true }), "editor");
  const again = f.ed.view.dom.querySelector('.pc-find input[aria-label="Find"]') as HTMLInputElement;
  expect(again.value).toBe("tea");
});

test("closeFind says whether there was a bar to close", () => {
  const f = setup("tea");
  expect(closeFind(f.ed.view)).toBe(true);
  expect(closeFind(f.ed.view)).toBe(false);
});

test("in a very long note only the first million characters are counted, and the count says so", () => {
  const f = setup(`tea ${"x".repeat(1_000_100)} tea`);
  f.find("tea");
  expect(f.selected()).toEqual([0, 3]);
  expect(f.count()).toBe("1 of 1+");
});

test("a match beyond the counted part is still found, and no count is claimed", () => {
  const f = setup(`${"x".repeat(1_000_100)} tea`);
  f.find("tea");
  expect(f.selected()).toEqual([1_000_101, 1_000_104]);
  expect(f.count()).toBe("");
});

test("case and word options also constrain replacements", () => {
  const f = setup("tea TEA team tea");
  f.find("tea");
  expect(f.count()).toBe("1 of 4");
  f.button("Whole word").click();
  expect(f.count()).toBe("1 of 3");
  f.button("Match case").click();
  expect(f.count()).toBe("1 of 2");
  f.button("Show replace").click();
  f.type(f.field("Replace with"), "mint");
  f.button("All").click();
  expect(f.ed.getText()).toBe("mint TEA team mint");
});

test("a match inside folded properties reveals the matching source", () => {
  const f = setup("---\nstatus: open\n---\n\n# Title", { mode: "formatted" });
  expect(f.ed.view.dom.querySelector(".pc-props")).not.toBeNull();
  f.find("status");
  expect(f.ed.view.dom.querySelector(".pc-props")).toBeNull();
  expect(f.ed.view.dom.querySelector(".cm-searchMatch")?.textContent).toBe("status");
});
