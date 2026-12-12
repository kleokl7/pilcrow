import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { renderInline } from "../editor/blocks";
import { h } from "./dom";
import { icon } from "./icons";

type Entry = { title: string; pos: number; level: number; done?: boolean };

/** Use the same parser as the editor, so code fences, metadata and escaped marks stay out of the outline. */
export function outline(view: EditorView, close: () => void) {
  const { state } = view;
  const { doc } = state;
  const tree = ensureSyntaxTree(state, doc.length, 60) ?? syntaxTree(state);
  const headings: Entry[] = [], tasks: Entry[] = [];
  const limit = 500;
  tree.iterate({
    enter(node) {
      if (["Frontmatter", "CodeBlock", "FencedCode"].includes(node.name)) return false;
      const heading = /^(?:ATX|Setext)Heading(\d)$/.exec(node.name);
      if (heading && headings.length <= limit) {
        const title = state.sliceDoc(node.from, node.to).replace(/^#+(?:\s+|$)/, "").replace(/\s+#+\s*$|\n\s*[=-]+\s*$/, "").trim();
        headings.push({ title: title || "Untitled heading", level: Number(heading[1]), pos: node.from });
        return false;
      }
      if (node.name === "TaskMarker" && tasks.length <= limit) {
        tasks.push({ title: state.sliceDoc(node.to, doc.lineAt(node.to).to).trim() || "Untitled task",
          level: 1, done: /x/i.test(state.sliceDoc(node.from, node.to)), pos: node.to });
      }
    },
  });

  const count = (n: number, name: string) => `${n.toLocaleString()} ${name}${n === 1 ? "" : "s"}`;
  const stats = [count(doc.lines, "line")];
  if (doc.length <= 1_000_000) {
    const words = state.sliceDoc().match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
    stats.unshift(count(words, "word"));
    if (words) stats.push(`${Math.ceil(words / 220)} min read`);
  }
  const body = h("div", { class: "pc-outline-list" });
  const tabs = h("div", { class: "pc-segments" });
  const show = (entries: Entry[], selected: HTMLButtonElement) => {
    for (const button of tabs.children) button.setAttribute("aria-pressed", String(button === selected));
    body.replaceChildren();
    for (const entry of entries.slice(0, limit)) {
      const line = doc.lineAt(entry.pos);
      const control = h("button", { type: "button", class: "pc-jump" },
        entry.done === undefined ? h("span", { class: "pc-level" }, "H" + entry.level)
          : h("span", { class: entry.done ? "pc-check pc-check-on" : "pc-check", "aria-label": entry.done ? "Done" : "To do" }),
        h("span", { class: entry.done ? "pc-done-text" : "" }, renderInline(entry.title)),
        h("span", { class: "pc-line-no" }, String(line.number)));
      control.style.paddingLeft = `${Math.min(3, entry.level - 1) * 14}px`;
      control.addEventListener("click", () => {
        close();
        view.dispatch({ selection: { anchor: line.to }, effects: EditorView.scrollIntoView(line.from, { y: "start", yMargin: 18 }) });
      });
      body.append(control);
    }
    if (!entries.length) body.append(h("p", { class: "pc-empty" }, entries === headings ? "No headings in this note." : "No checklist items in this note."));
    if (tree.length < doc.length || entries.length > limit) body.append(h("p", { class: "pc-empty" }, "Only the first part of this note is listed."));
  };
  const tab = (label: string, entries: Entry[]) => {
    const button = h("button", { type: "button" }, label);
    button.addEventListener("click", () => show(entries, button));
    tabs.append(button);
    return button;
  };
  const headTab = tab("Headings", headings);
  const tasksTab = tab(tasks.length && tasks.length <= limit ? `Tasks · ${tasks.filter(t => t.done).length}/${tasks.length}` : "Tasks", tasks);
  if (!headings.length && tasks.length) show(tasks, tasksTab);
  else show(headings, headTab);
  return h("div", { class: "pc-outline" }, h("h2", {}, icon("outline"), "Note outline"), h("p", {}, stats.join("  ·  ")), tabs, body);
}
