import { type Appearance, type NativeApi, type NativeEvent, type RecentNote, installDispatcher } from "../bridge";
import type { ViewMode } from "../editor/setup";
import { appearancePanel } from "./appearance";
import { PEN } from "../ink/format";
import { displayName, h } from "./dom";
import { outline } from "./outline";
import { insertTemplate, templateList } from "./templates";
import { type EditorScreen, renderEditorScreen } from "./editor-screen";
import { type LibraryState, renderHome, sortLabels } from "./home";
import { createInkReader } from "./ink-reader";
import { type Sheet, Sheets, conflictQuestion, discardQuestion, draftList, draftText, lostNote, menu } from "./sheets";

/** How long a one-line notice stays on screen. */
const NOTICE_MS = 4000;

/** Builds the whole interface inside `root` and connects it to the Android side. */
export function mountApp(root: HTMLElement, native: NativeApi): void {
  const stage = root.appendChild(h("div", { class: "pc-stage" }));
  const sheets = new Sheets(root);
  const reader = createInkReader({ native, sheets, toast: (message) => toast(message), screen: () => screen });
  let viewMode: ViewMode = "formatted";
  let lineNumbers = false;
  let pen = PEN;
  let recents: RecentNote[] = [];
  let screen: EditorScreen | null = null;
  let home: ReturnType<typeof renderHome> | null = null;
  const library: LibraryState = { query: "", sort: "latest" };
  const appearance: Appearance = { theme: "system", textSize: 17, serif: false };
  const applyAppearance = () => {
    const { theme, textSize, serif } = appearance;
    if (theme === "system") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.dataset.theme = theme;
    root.style.setProperty("--text-size", textSize + "px");
    root.style.setProperty("--note-font", serif ? "var(--serif)" : "var(--ui)");
    screen?.editor.view.requestMeasure();
  };
  const openAppearance = () => {
    const sheet = sheets.open(appearancePanel(appearance, () => {
      applyAppearance();
      native.setAppearance(appearance.theme, appearance.textSize, appearance.serif);
    }, () => sheet.close()));
  };
  let conflict: Sheet | null = null;
  let toastTimer: ReturnType<typeof setTimeout> | null = null;

  const show = (el: HTMLElement) => stage.replaceChildren(el);

  /** The list scrolls as a whole on a phone and by itself on a tablet. */
  const homeScrollers = () => stage.querySelectorAll(".pc-home-scroll, .pc-home-list");
  let homeScroll: number[] = [];

  const openDrafts = () => native.requestDrafts();

  /** Nothing typed may still be waiting in the editor when the note leaves the screen. Native also learns where the user was. */
  const settle = () => {
    screen?.reportPosition();
    screen?.flushChanges();
  };

  const closeDocument = () => {
    settle();
    native.closeDocument();
  };

  // The app is leaving the screen: Android may stop this page at any moment.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") settle();
    else home?.refreshTimes();
  });
  window.addEventListener("pagehide", settle);

  const showHome = () => {
    if (home) homeScroll = [...homeScrollers()].map((el) => el.scrollTop);
    screen?.destroy();
    screen = null;
    conflict = null;
    sheets.closeAll();
    home = renderHome(recents, library, {
      onOpen: () => native.openPicker(),
      onNew: () => native.createNote(),
      onTemplate: (id) => native.createFromTemplate(id),
      onRecent: (id) => native.openRecent(id),
      onDrafts: openDrafts,
      onSort: () => {
        const items = (Object.keys(sortLabels) as (keyof typeof sortLabels)[]).map((sort) => ({
          label: sortLabels[sort],
          icon: library.sort === sort ? "check" as const : undefined,
          run: () => {
            library.sort = sort;
            native.setSort(sort);
            showHome();
            homeScrollers().forEach((el) => (el.scrollTop = 0));
          },
        }));
        const sheet = sheets.open(menu(items, () => sheet.close(), "Sort notes"));
      },
      onOptions: (note) => {
        const sheet = sheets.open(menu([
          { label: note.pinned ? "Unpin note" : "Pin note", icon: note.pinned ? "unpin" : "pin", run: () => native.setPinned(note.id, !note.pinned) },
          { label: "Remove from recents", icon: "remove", run: () => native.forgetRecent(note.id) },
        ], () => sheet.close(), note.name));
      },
      onMenu: () => {
        const sheet = sheets.open(menu([
          { label: "New from template", icon: "templates", run: () => {
            const templates = sheets.open(templateList((id) => { templates.close(); native.createFromTemplate(id); }));
          } },
          { label: "Recent drafts", icon: "history", run: openDrafts },
          { label: "Appearance", icon: "appearance", run: openAppearance },
        ], () => sheet.close(), "Pilcrow"));
      },
    });
    show(home.el);
    homeScrollers().forEach((el, i) => (el.scrollTop = homeScroll[i] ?? 0));
  };

  const showDocument = (event: Extract<NativeEvent, { type: "document" }>) => {
    screen?.destroy();
    conflict = null;
    sheets.closeAll();
    if (home) homeScroll = [...homeScrollers()].map((el) => el.scrollTop);
    home = null;
    const openOutline = () => {
      current.closeFind();
      const sheet = sheets.open(outline(current.editor.view, () => sheet.close()));
    };
    const current = renderEditorScreen({
      name: event.name,
      kind: event.kind,
      place: event.place,
      text: event.text,
      cursor: event.cursor,
      top: event.top,
      mode: viewMode,
      lineNumbers,
      pen,
      onPen: (chosen) => {
        pen = chosen;
        native.setInkPen(Math.round(chosen * 10));
      },
      readOnly: event.readOnly,
      notice: event.notice,
      draftOfferAt: event.draftOfferAt,
      onBack: closeDocument,
      onOutline: openOutline,
      onMenu: () => {
        const sheet = sheets.open(menu([
          { label: "Find in note", icon: "search", run: () => current.find() },
          { label: current.otherViewLabel(), icon: "code", run: () => current.toggleMode() },
          {
            icon: "lines",
            label: lineNumbers ? "Hide line numbers" : "Show line numbers",
            run: () => {
              lineNumbers = !lineNumbers;
              current.editor.setLineNumbers(lineNumbers);
              native.setLineNumbers(lineNumbers);
            },
          },
          { label: "Copy all text", icon: "copy", run: () => native.copyText(current.editor.getText()) },
          { label: "Recent drafts", icon: "history", run: openDrafts },
          ...(reader.isOn() ? [{ label: "Handwriting language", icon: "pen" as const, run: reader.choose }] : []),
          { label: "Appearance", icon: "appearance", run: openAppearance },
        ], () => sheet.close(), displayName(event.name)));
      },
      onMode: (mode) => {
        viewMode = mode;
        native.setViewMode(mode);
      },
      // The token is fixed here, so a change that leaves late still names the note it was typed in.
      onChange: (text) => native.docChanged(event.token, text),
      onPosition: (cursor, top) => native.setPosition(event.token, cursor, top),
      onRetry: () => native.retrySave(),
      onDraftAnswer: (restore) => native.answerDraftOffer(restore),
      onOpenUrl: (url) => native.openUrl(url),
      onAskDiscard: (discard) => {
        const sheet = sheets.open(discardQuestion({
          discard: () => {
            sheet.close();
            discard();
          },
          keep: () => sheet.close(),
        }));
      },
      onInkToText: (range) => reader.read(current, range),
      onSay: toast,
      onPreparePage: (ref, html) => native.preparePage(ref, html),
    });
    screen = current;
    show(current.el);
    if (event.template && event.kind === "markdown" && event.draftOfferAt === null) insertTemplate(current.editor, event.template);
    // There is nothing to read in an empty note: it is there to be written.
    if (event.kind === "markdown" && !event.text && !event.readOnly && event.draftOfferAt === null) current.editor.focus();
  };

  const toast = (message: string) => {
    root.querySelector(".pc-toast")?.remove();
    if (toastTimer) clearTimeout(toastTimer);
    const el = root.appendChild(h("div", { class: "pc-toast", role: "status" }, message));
    toastTimer = setTimeout(() => el.remove(), NOTICE_MS);
    return () => el.remove();
  };

  installDispatcher((event) => {
    switch (event.type) {
      case "settings":
        viewMode = event.viewMode;
        lineNumbers = event.lineNumbers;
        pen = (event.inkPen ?? PEN * 10) / 10;
        library.sort = event.sort ?? "latest";
        appearance.theme = event.theme ?? "system";
        appearance.textSize = event.textSize ?? 17;
        appearance.serif = event.serif ?? false;
        reader.setLanguage(event.inkLanguage ?? null);
        applyAppearance();
        break;
      case "home":
        recents = event.recents;
        showHome();
        break;
      case "document":
        showDocument(event);
        break;
      case "saveState":
        screen?.setSaveState(event.state);
        if (event.state === "conflict") {
          conflict ??= sheets.open(conflictQuestion((choice) => native.resolveConflict(choice)), false);
        } else if (conflict) {
          conflict.close();
          conflict = null;
        }
        break;
      case "drafts": {
        sheets.closeAll(false);
        sheets.open(draftList(event.drafts, (id) => native.readDraft(id)));
        break;
      }
      case "draftText": {
        sheets.closeAll(false);
        const sheet = sheets.open(draftText(event.name, event.text, {
          copy: () => native.copyText(event.text),
          remove: () => {
            native.discardDraft(event.id);
            sheet.close();
          },
        }));
        break;
      }
      case "notice":
        toast(event.message);
        break;
      case "page":
        screen?.showPage(event.ref, event.url, event.scripts);
        break;
      case "ink":
        reader.changed(event);
        break;
      case "inkText":
        reader.answer(event);
        break;
      case "lost": {
        sheets.closeAll(false);
        const sheet = sheets.open(lostNote(event.name, {
          find: () => {
            sheet.close();
            native.findAgain(event.id);
          },
          forget: () => {
            sheet.close();
            native.forgetRecent(event.id);
          },
        }));
        break;
      }
      case "back": {
        const top = sheets.top();
        if (top) {
          if (top.dismissable) top.close();
        } else if (screen) {
          if (!screen.backFromWriting() && !screen.closeFind()) closeDocument();
        } else if (!home?.clearSearch()) {
          native.exitApp();
        }
        break;
      }
    }
  });

  native.ready();
}
