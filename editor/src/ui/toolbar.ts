import { redo, redoDepth, undo, undoDepth } from "@codemirror/commands";
import { StateEffect } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import {
  cycleHeading, indentItem, insertLink, outdentItem, toggleBold, toggleBullet, toggleCode, toggleItalic, toggleNumbered, toggleQuote, toggleStrike,
  toggleTaskItem,
} from "../editor/commands";
import type { PilcrowEditor } from "../editor/setup";

interface Button {
  label: string;
  /** Text or the inner markup of a 24 x 24 icon. */
  face: string;
  cls?: string;
  run: (view: EditorView) => boolean;
}

const icon = (paths: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;

const FORMAT: Button[] = [
  { label: "Heading", face: "H", run: cycleHeading },
  { label: "Bold", face: "B", run: toggleBold },
  { label: "Italic", face: "I", cls: "pc-tb-italic", run: toggleItalic },
  { label: "Checkbox", face: icon('<rect x="4.5" y="4.5" width="15" height="15" rx="4"/><path d="M8.5 12.3l2.6 2.6 4.6-5.2"/>'), run: toggleTaskItem },
  { label: "Bullet list", face: icon('<path d="M9.5 7h10M9.5 12h10M9.5 17h10"/><path d="M5 7v.01M5 12v.01M5 17v.01" stroke-width="2.8"/>'), run: toggleBullet },
  { label: "Numbered list", face: icon('<path d="M10.5 7h9M10.5 12h9M10.5 17h9"/><path d="M4.4 5.6l1.4-.8V9M4.2 14.6c.2-1.1 2.6-1.2 2.5.2-.1.9-1.6 1.6-2.6 2.7h2.8" stroke-width="1.5"/>'), run: toggleNumbered },
  { label: "Indent", face: icon('<path d="M4 6h16M11 12h9M4 18h16M4 9.5l3 2.5-3 2.5"/>'), run: indentItem },
  { label: "Outdent", face: icon('<path d="M4 6h16M11 12h9M4 18h16M7.5 9.5l-3 2.5 3 2.5"/>'), run: outdentItem },
  { label: "Link", face: icon('<path d="M10.5 13.5a4 4 0 0 0 5.7 0l2.6-2.6a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M13.5 10.5a4 4 0 0 0-5.7 0l-2.6 2.6a4 4 0 0 0 5.7 5.7l1-1"/>'), run: insertLink },
  { label: "Quote", face: icon('<path d="M5 6.5v11" stroke-width="2.6"/><path d="M10 8h9.5M10 12h9.5M10 16h6"/>'), run: toggleQuote },
  { label: "Code", face: icon('<path d="M9 7.5L4.5 12 9 16.5M15 7.5l4.5 4.5-4.5 4.5"/>'), run: toggleCode },
  { label: "Strikethrough", face: "S", cls: "pc-tb-strike", run: toggleStrike },
];
const HANDWRITING = icon('<path d="M4 20l1.2-4.6L15.6 5a2 2 0 0 1 2.8 0l.6.6a2 2 0 0 1 0 2.8L8.6 18.8z"/><path d="M13.6 7l3.4 3.4M14 20h6"/>');
const HISTORY: Button[] = [
  { label: "Undo", face: icon('<path d="M8 5L4 9l4 4"/><path d="M4.5 9H14a5 5 0 0 1 0 10h-3"/>'), run: undo },
  { label: "Redo", face: icon('<path d="M16 5l4 4-4 4"/><path d="M19.5 9H10a5 5 0 0 0 0 10h3"/>'), run: redo },
];

/**
 * The formatting bar that sits directly above the keyboard. Without `formatting`, only Undo and Redo.
 *
 * A note opens for reading, and the bar comes with the cursor. Before the first tap in the text the cursor stands
 * unseen at the top or where it was left, and a button would change a line that nobody is looking at. Undo and Redo
 * also show while reading once there is something to undo: a checkbox can be ticked without a cursor.
 */
export function createToolbar(opts: { editor: PilcrowEditor; formatting?: boolean; onHandwriting?: () => void }): HTMLElement {
  const bar = document.createElement("div");
  bar.className = "pc-toolbar";
  bar.setAttribute("role", "toolbar");
  bar.setAttribute("aria-label", "Formatting");

  const group = (buttons: Button[], cls: string) => {
    const el = bar.appendChild(document.createElement("div"));
    el.className = cls;
    for (const b of buttons) {
      const button = el.appendChild(document.createElement("button"));
      button.type = "button";
      button.className = b.cls ? `pc-tb ${b.cls}` : "pc-tb";
      button.setAttribute("aria-label", b.label);
      button.title = b.label;
      button.innerHTML = b.face;
      // Cancelling pointerdown keeps the focus in the editor, so the keyboard stays open.
      button.addEventListener("pointerdown", (event) => event.preventDefault());
      // The command runs on the tap itself: a swipe along the bar starts on a button too.
      button.addEventListener("click", () => b.run(opts.editor.view));
    }
    return el;
  };
  const { view } = opts.editor;
  const buttons = [...FORMAT];
  const { onHandwriting } = opts;
  if (onHandwriting) {
    const after = buttons.findIndex((b) => b.run === toggleTaskItem) + 1;
    buttons.splice(after, 0, { label: "Handwriting", face: HANDWRITING, run: () => (onHandwriting(), true) });
  }
  const format = (opts.formatting ?? true) ? group(buttons, "pc-tb-scroll") : null;
  group(HISTORY, "pc-tb-fixed");
  const [back, forward] = bar.querySelectorAll<HTMLButtonElement>(".pc-tb-fixed button");
  let editing = view.hasFocus;
  const sync = () => {
    back.disabled = undoDepth(view.state) === 0;
    forward.disabled = redoDepth(view.state) === 0;
    if (format) format.hidden = !editing;
    bar.hidden = !editing && back.disabled && forward.disabled;
  };
  for (const [event, on] of [["focus", true], ["blur", false]] as const) {
    view.contentDOM.addEventListener(event, () => {
      editing = on;
      sync();
    });
  }
  view.dispatch({ effects: StateEffect.appendConfig.of(EditorView.updateListener.of(sync)) });
  sync();
  return bar;
}
