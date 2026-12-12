import type { Template } from "../bridge";
import type { PilcrowEditor } from "../editor/setup";
import { h } from "./dom";
import { icon } from "./icons";

const templates = [
  { id: "daily", label: "Daily note", detail: "Priorities, notes and reflections" },
  { id: "meeting", label: "Meeting notes", detail: "Agenda, decisions and next steps" },
  { id: "checklist", label: "Checklist", detail: "A list with tappable checkboxes" },
] as const;

export function templateList(choose: (id: Template) => void) {
  const list = h("div", { class: "pc-templates" }, h("h2", {}, "Start with a template"));
  for (const { id, label, detail } of templates) {
    const button = h("button", { type: "button", class: "pc-template", "aria-label": label },
      h("span", { class: "pc-tile " + id }, icon(id)),
      h("span", { class: "pc-note-text" }, h("span", { class: "pc-note-name" }, label), h("span", { class: "pc-note-place" }, detail)),
      icon("next"));
    button.addEventListener("click", () => choose(id));
    list.append(button);
  }
  return list;
}

export function insertTemplate(editor: PilcrowEditor, template: Template) {
  const date = new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
  const text = {
    daily: `# ${date}\n\n## Priorities\n\n- [ ] \n\n## Notes\n\n\n## Reflections\n\n`,
    meeting: `# Meeting notes\n\n${date}\n\n## Agenda\n\n- \n\n## Decisions\n\n- \n\n## Next steps\n\n- [ ] \n`,
    checklist: "# Checklist\n\n- [ ] \n",
  }[template];
  const view = editor.view;
  if (view.state.readOnly || view.state.doc.length || !text) return;
  view.dispatch({
    changes: { from: 0, insert: text },
    selection: { anchor: text.indexOf("\n", text.indexOf("\n- ") + 1) },
    userEvent: "input.template",
  });
}
