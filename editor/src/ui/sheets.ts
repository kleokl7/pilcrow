import type { DraftRow } from "../bridge";
import { foldInk } from "../ink/format";
import { languageChoices, pickLanguage } from "../ink/languages";
import { displayName, h } from "./dom";
import { type Icon, icon } from "./icons";
import { noteRow } from "./home";

export interface Sheet {
  el: HTMLElement;
  /** False for the conflict question: it only goes away when it is answered. */
  dismissable: boolean;
  close(): void;
}

/** Sheets stack on top of the screen. The app owns the stack so that Back can close the top one. */
export class Sheets {
  private stack: Sheet[] = [];
  constructor(private root: HTMLElement) {}

  open(content: HTMLElement, dismissable = true): Sheet {
    const scrim = h("div", { class: "pc-scrim" });
    const panel = h("div", { class: "pc-sheet", role: "dialog", "aria-modal": "true", tabindex: "-1",
      "aria-label": content.querySelector("h2")?.textContent || "Note options" }, content);
    const previous = document.activeElement;
    const below = this.top()?.el ?? this.root.querySelector<HTMLElement>(".pc-stage")!;
    below.inert = true;
    const el = h("div", { class: "pc-sheet-layer" }, scrim, panel);
    const sheet: Sheet = {
      el,
      dismissable,
      close: () => {
        if (!el.parentNode) return;
        el.remove();
        below.inert = false;
        if (previous instanceof HTMLButtonElement) previous.focus({ preventScroll: true });
        this.stack = this.stack.filter((s) => s !== sheet);
      },
    };
    if (dismissable) {
      scrim.addEventListener("click", sheet.close);
      panel.addEventListener("keydown", (event) => {
        if (event.key === "Escape") { event.preventDefault(); sheet.close(); }
      });
    }
    this.root.append(el);
    this.stack.push(sheet);
    panel.focus({ preventScroll: true });
    return sheet;
  }

  top(): Sheet | undefined {
    return this.stack[this.stack.length - 1];
  }

  closeAll(includeLocked = true) {
    for (const sheet of [...this.stack].reverse()) if (includeLocked || sheet.dismissable) sheet.close();
  }
}

export function menu(items: { label: string; icon?: Icon; run(): void }[], close: () => void, title?: string): HTMLElement {
  const list = h("div", { class: "pc-menu" }, title ? h("h2", {}, title) : null);
  for (const item of items) {
    const button = h("button", { type: "button", class: "pc-menu-item" }, item.icon ? icon(item.icon) : null, item.label);
    button.addEventListener("click", () => {
      close();
      item.run();
    });
    list.append(button);
  }
  return list;
}

export function conflictQuestion(answer: (choice: "mine" | "theirs" | "copy") => void): HTMLElement {
  const choice = (label: string, detail: string, value: "mine" | "theirs" | "copy") => {
    const button = h("button", { type: "button", class: "pc-choice" }, h("b", {}, label), h("small", {}, detail));
    button.addEventListener("click", () => answer(value));
    return button;
  };
  return h("div", { class: "pc-question" },
    h("h2", {}, "Which version should you keep?"),
    h("p", {}, "This note changed on another device after you opened it."),
    h("div", { class: "pc-choices" },
      choice("Keep mine", "Replaces the other version. A copy of it stays under Recent drafts for a week.", "mine"),
      choice("Load theirs", "Shows the other version, and offers your text back as a draft.", "theirs"),
      choice("Save mine as a copy", "Keeps both. You choose where the copy goes.", "copy")),
  );
}

/** Cancel on the writing page, once something was written. */
export function discardQuestion(on: { discard(): void; keep(): void }): HTMLElement {
  const discard = h("button", { type: "button", class: "pc-btn quiet" }, "Discard");
  discard.addEventListener("click", on.discard);
  const keep = h("button", { type: "button", class: "pc-btn primary" }, "Keep writing");
  keep.addEventListener("click", on.keep);
  return h("div", { class: "pc-question" }, h("h2", {}, "Discard this handwriting?"), keep, discard);
}

export interface LanguageSheet {
  el: HTMLElement;
  /** The download has begun. */
  busy(): void;
  failed(message: string): void;
}

/**
 * The language in which handwriting is turned into text. While that is off (`current` is null) this is also where the
 * user learns what is downloaded and what Google gets, and agrees to it or not.
 */
export function languageSheet(current: string | null, on: { start(language: string): void; off(): void; close(): void }): LanguageSheet {
  const chosen = current ?? pickLanguage(navigator.languages);
  const select = h("select", {}, ...languageChoices(chosen).map(([tag, name]) => h("option", { value: tag }, name)));
  select.value = chosen;
  const start = h("button", { type: "button", class: "pc-btn primary" });
  start.addEventListener("click", () => on.start(select.value));
  const second = h("button", { type: "button", class: "pc-btn quiet" }, current ? "Turn off" : "Not now");
  second.addEventListener("click", current ? on.off : on.close);
  const alert = h("p", { class: "pc-alert", role: "alert" });
  const idle = () => {
    start.textContent = current ? "Download this language" : "Download and continue";
    // The language that is here already needs no download.
    start.disabled = select.value === current;
    if (!current) second.textContent = "Not now";
    select.disabled = false;
  };
  select.addEventListener("change", idle);
  idle();
  const small = (text: string) => h("p", { class: "pc-question-more" }, text);
  const download = "is downloaded once, about 20 MB. After that this works without a connection.";
  return {
    el: h("div", { class: "pc-question pc-language" },
      h("h2", {}, current ? "Handwriting language" : "Turn handwriting into text"),
      current ? null : h("p", {}, "Pilcrow uses Google’s ML Kit to read your handwriting on this phone. Your handwriting and the text are not sent to Google."),
      h("label", { class: "pc-field" }, h("span", {}, "Language"), select),
      ...(current
        ? [small(`A new language ${download} The one you have stays on this phone too, so changing back needs no download.`),
          small("Turning this off deletes the languages from this phone, at the latest when Pilcrow next starts. Usage statistics that ML Kit has already collected may still be sent to Google.")]
        : [small(`The language ${download}`),
          small("Google does get usage statistics from ML Kit: your phone model and Android version, the app’s name and version, an ID for this installation, the language, and how the reading goes (speed, sizes, errors). You can turn this off in the note’s More menu. Statistics collected until then may still be sent.")]),
      alert, start, second),
    busy() {
      alert.textContent = "";
      start.textContent = "Downloading…";
      // The download goes on without the sheet.
      if (!current) second.textContent = "Close";
      start.disabled = select.disabled = true;
    },
    failed(message) {
      idle();
      alert.textContent = message;
    },
  };
}

/** A recent note that can no longer be opened: usually one that came from "Open with", once the app was closed. */
export function lostNote(name: string, on: { find(): void; forget(): void }): HTMLElement {
  const find = h("button", { type: "button", class: "pc-btn primary" }, "Find it again");
  find.addEventListener("click", on.find);
  const forget = h("button", { type: "button", class: "pc-btn quiet" }, "Remove from recents");
  forget.addEventListener("click", on.forget);
  return h("div", { class: "pc-question" },
    h("h2", {}, "File access expired"),
    h("p", {}, `Pilcrow can no longer open ${displayName(name)}.`),
    h("p", { class: "pc-question-more" }, "A note opened from another app, such as Drive, is lent to Pilcrow until Pilcrow closes. Find this one once in the picker and Pilcrow will keep access."),
    find,
    forget,
  );
}

export function draftList(drafts: DraftRow[], onTap: (id: string) => void): HTMLElement {
  const list = h("div", { class: "pc-drafts" }, h("h2", {}, "Recent drafts"));
  if (!drafts.length) list.append(h("p", { class: "pc-empty" }, "No drafts. Pilcrow keeps a copy here of everything you type, for seven days."));
  for (const draft of drafts) {
    list.append(noteRow({
      name: draft.name,
      second: draft.saved ? "Saved" : "Not saved",
      unsaved: !draft.saved,
      at: draft.updatedAt,
      onTap: () => onTap(draft.id),
    }));
  }
  return list;
}

export function draftText(name: string, text: string, on: { copy(): void; remove(): void }): HTMLElement {
  const copy = h("button", { type: "button", class: "pc-btn primary" }, "Copy all");
  copy.addEventListener("click", on.copy);
  const remove = h("button", { type: "button", class: "pc-btn quiet" }, "Delete");
  remove.addEventListener("click", () => {
    const cancel = h("button", { type: "button", class: "pc-btn quiet" }, "Cancel");
    const confirm = h("button", { type: "button", class: "pc-btn primary" }, "Delete draft");
    const actions = remove.parentElement!;
    confirm.addEventListener("click", on.remove);
    cancel.addEventListener("click", () => { actions.replaceChildren(copy, remove); remove.focus(); });
    actions.replaceChildren(h("p", {}, "Delete this local draft? The original file will stay where it is."), cancel, confirm);
    cancel.focus();
  });
  return h("div", { class: "pc-draft" },
    h("h2", {}, displayName(name)),
    h("pre", { class: "pc-draft-text" }, foldInk(text, "[Handwriting]")),
    h("div", { class: "pc-draft-actions" }, copy, remove),
  );
}
