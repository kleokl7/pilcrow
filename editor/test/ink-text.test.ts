import { undo } from "@codemirror/commands";
import type { EditorView } from "@codemirror/view";
import { type NativeEvent, createFakeNative } from "../src/bridge";
import { type Drawing, type Stroke, inkBlock } from "../src/ink/format";
import { LANGUAGES, languageName, pickLanguage } from "../src/ink/languages";
import { inkRequest, readText } from "../src/ink/text";
import { nodes } from "./helpers/tree";
import { mountApp } from "../src/ui/app";

const at = (x: number, y: number) => ({ x, y, p: 128 });
/** An upright letter of the usual height. */
const letter = (x: number, y: number): Stroke => [at(x, y), at(x + 2, y + 20)];
const drawing: Drawing = { width: 384, strokes: [letter(10, 20), letter(30, 20), letter(10, 80)] };
const other: Drawing = { width: 384, strokes: [letter(50, 20)] };
const NOTE = `Hello\n\n${inkBlock(drawing)}\n\nworld`;

describe("the text that comes back", () => {
  test("each written line is a line, and empty ones are left out", () => {
    expect(readText(["launch Tuesday", "", "  banner "])).toBe("launch Tuesday\nbanner");
    expect(readText(["", " "])).toBe("");
    expect(readText([])).toBe("");
  });

  test("nothing in it becomes formatting by accident", () => {
    for (const line of ["# one", "#", "> said", "- milk", "+ milk", "* milk", "1. first", "2) second", "---", "- - -", "***", "___", "===", "```js", "~~~", "a *b* c", "_x_ y", "`code`", "[a](b)",
      "![a](b)", "<b>hi</b>", "~~gone~~", "a \\* b", "&amp; so", "[^1] note", "| a | b |", "http <http://a.b>", "a __b__", "a | b\n--- | ---", "[[link]]", "- [ ] task", "[a]: b", "ends \\", "<!-- x -->", "    code"]) {
      const text = "Above\n\n" + readText([line, "next"]) + "\n";
      const found = nodes(text).map((node) => node.split("@")[0]);
      expect(found.filter((name) => !["Document", "Paragraph", "Escape", "URL"].includes(name)), `${line} → ${text}`).toEqual([]);
    }
  });

  test("ordinary words, sums and names stay as they are", () => {
    for (const line of ["Call Sam at 3.30", "2 * 3 = 6", "a < b", "snake_case", "50% off!", "It's 1.5 km - far", "R&D", "Q3: launch", "~20 people", "-5 degrees", "#1 idea"]) expect(readText([line])).toBe(line);
  });
});

describe("what is asked", () => {
  test("one entry for each written line: the size of a row, and its strokes from its own top", () => {
    const lines = JSON.parse(inkRequest(drawing)) as [number, number, number[][]][];
    expect(lines.length).toBe(2);
    expect(lines.map(([width]) => width)).toEqual([384, 384]);
    expect(lines[0][2].length).toBe(2);
    expect(lines[1][2]).toEqual([[10, 10, 12, 30]]);
    expect(lines[0][1]).toBe(40);
  });

  test("letters larger than a row get a larger one", () => {
    const [[, height]] = JSON.parse(inkRequest({ width: 384, strokes: [[at(0, 0), at(10, 90)]] })) as [number, number][];
    expect(height).toBeGreaterThanOrEqual(90);
  });
});

describe("languages", () => {
  test("the phone's own language is the first choice", () => {
    for (const [phone, tag] of [["en-US", "en-US"], ["en-IE", "en"], ["el-GR", "el"], ["de-AT", "de-AT"], ["zh-CN", "zh-Hani-CN"], ["zh-Hant-TW", "zh-Hani-TW"], ["sr-RS", "sr-Cyrl"], ["sr-Latn-RS", "sr-Latn-RS"],
      ["nb-NO", "no"], ["hi-IN", "hi"], ["pt-BR", "pt-BR"], ["fil-PH", "fil-Latn"], ["mk-MK", "mk"], ["sq-AL", "sq"]]) expect(pickLanguage([phone]), phone).toBe(tag);
  });

  test("the next language of the phone, and then English, when the first is not there", () => {
    expect(pickLanguage(["qaa", "fr-FR"])).toBe("fr-FR");
    expect(pickLanguage(["qaa", "not a tag"])).toBe("en-US");
    expect(pickLanguage([])).toBe("en-US");
  });

  test("the list has names people know, once each", () => {
    expect(languageName("el")).toBe("Greek");
    const names = LANGUAGES.map(languageName);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("in the app", () => {
  function setup(inkLanguage: string | null = null, text = NOTE) {
    document.body.innerHTML = '<div id="app"></div>';
    const root = document.getElementById("app")!;
    const log: string[] = [];
    mountApp(root, createFakeNative(log));
    const send = (event: NativeEvent) => (window as unknown as { pilcrow: { dispatch(json: string): void } }).pilcrow.dispatch(JSON.stringify(event));
    const open = (token: string, note: string) =>
      send({ type: "document", token, name: "Note.md", kind: "markdown", place: "Drive", text: note, readOnly: false, notice: null, draftOfferAt: null, cursor: 0, top: 0 });
    send({ type: "settings", viewMode: "formatted", lineNumbers: false, inkLanguage });
    open("t1", text);
    const button = (label: string) => [...root.querySelectorAll("button")].filter((b) => (b.getAttribute("aria-label") ?? b.textContent!.trim()) === label).pop()!;
    const view = () => (root.querySelector(".cm-editor") as unknown as { pilcrowView: EditorView }).pilcrowView;
    const toText = () => {
      if (!button("Turn into text")) root.querySelector(".pc-ink svg")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      button("Turn into text").click();
    };
    const asked = () => log.filter((l) => l.startsWith("recognizeInk")).map((l) => (JSON.parse(`[${l.slice("recognizeInk(".length, -1)}]`) as string[])[0]);
    const calls = (name: string) => log.filter((l) => l.startsWith(name + "("));
    return { root, send, open, button, view, toText, asked, calls, text: () => view().state.doc.toString(), sheet: () => root.querySelector<HTMLElement>(".pc-sheet"), toast: () => root.querySelector(".pc-toast")?.textContent };
  }
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  test("the first time it says what is downloaded and what Google gets, and does nothing until the user agrees", () => {
    const { toText, sheet, button, calls, text } = setup();
    toText();
    for (const words of ["20 MB", "on this phone", "Google", "usage statistics", "phone model", "Android version", "app’s name and version", "ID for this installation", "language", "speed", "errors", "turn this off", "may still be sent", "not sent to Google"]) expect(sheet()!.textContent, words).toContain(words);
    expect(sheet()!.querySelector("select")!.value).toBe("en-US");
    expect([...calls("turnOnInk"), ...calls("recognizeInk")]).toEqual([]);
    button("Not now").click();
    expect(sheet()).toBeNull();
    expect([...calls("turnOnInk"), ...calls("recognizeInk")]).toEqual([]);
    expect(text()).toBe(NOTE);
  });

  test("agreeing downloads the language and then goes on by itself", () => {
    const { toText, sheet, button, calls, asked, send, text, view } = setup();
    toText();
    sheet()!.querySelector("select")!.value = "el";
    button("Download and continue").click();
    expect(calls("turnOnInk")).toEqual(['turnOnInk("el")']);
    expect(button("Downloading…").disabled).toBe(true);
    expect(button("Close")).toBeDefined();
    expect(sheet()!.querySelector("select")!.disabled).toBe(true);
    send({ type: "ink", language: "el" });
    expect(sheet()).toBeNull();
    send({ type: "inkText", ref: asked()[0], lines: ["launch", "banner"] });
    expect(text()).toBe(`Hello\n\n${inkBlock(drawing)}\n\nlaunch\nbanner\n\nworld`);
    undo(view());
    expect(text()).toBe(NOTE);
  });

  test("once it is on, a tap does it at once, and again adds the text again", () => {
    const { toText, sheet, asked, send, text } = setup("en-US");
    for (const word of ["one", "two"]) {
      toText();
      expect(sheet()).toBeNull();
      send({ type: "inkText", ref: asked().pop()!, lines: [word] });
    }
    expect(text()).toBe(`Hello\n\n${inkBlock(drawing)}\n\ntwo\n\none\n\nworld`);
  });

  test("a second tap while the first is being read asks nothing more", () => {
    const { toText, button, asked } = setup("en-US");
    toText();
    button("Turn into text").click();
    expect(asked().length).toBe(1);
  });

  test("the text goes to the file like typed text", () => {
    const { toText, asked, send, calls } = setup("en-US");
    toText();
    send({ type: "inkText", ref: asked()[0], lines: ["one"] });
    expect(calls("docChanged").length).toBe(1);
  });

  test("a failed download says so on the sheet, where it can be tried again", () => {
    const { toText, sheet, button, calls, send } = setup();
    toText();
    button("Download and continue").click();
    send({ type: "ink", language: null, error: "download" });
    expect(sheet()!.querySelector("[role=alert]")!.textContent).toBe("Could not download the language. Check your connection and try again.");
    button("Download and continue").click();
    expect(calls("turnOnInk").length).toBe(2);
    expect(sheet()!.querySelector("[role=alert]")!.textContent).toBe("");
  });

  test("a phone that cannot do it says so", () => {
    const first = setup();
    first.toText();
    first.button("Download and continue").click();
    first.send({ type: "ink", language: null, error: "unavailable" });
    expect(first.sheet()).toBeNull();
    expect(first.toast()).toBe("This phone cannot turn handwriting into text.");
    const later = setup("en-US");
    later.toText();
    later.send({ type: "inkText", ref: later.asked()[0], error: "unavailable" });
    expect(later.toast()).toBe("This phone cannot turn handwriting into text.");
  });

  test("a sheet closed during the download does not bring text later, but says when it is ready", () => {
    const { toText, sheet, button, asked, send, toast } = setup();
    toText();
    button("Download and continue").click();
    send({ type: "back" });
    expect(sheet()).toBeNull();
    send({ type: "ink", language: "en-US" });
    expect(asked()).toEqual([]);
    expect(toast()).toBe("Handwriting can now be turned into text.");
  });

  test("a sketch without words, and a failure, are said and change nothing", () => {
    const { toText, asked, send, text, toast } = setup("en-US");
    toText();
    send({ type: "inkText", ref: asked().pop()!, lines: ["", " "] });
    expect(toast()).toBe("No text found in this drawing.");
    toText();
    send({ type: "inkText", ref: asked().pop()!, error: "failed" });
    expect(toast()).toBe("This drawing could not be turned into text.");
    expect(text()).toBe(NOTE);
  });

  test("when the language has gone from the phone, the first sheet comes back", () => {
    const { toText, asked, send, sheet } = setup("en-US");
    toText();
    send({ type: "ink", language: null });
    send({ type: "inkText", ref: asked()[0], error: "off" });
    expect(sheet()!.textContent).toContain("Google");
  });

  describe("an answer that comes late", () => {
    test("finds its drawing where it is now", () => {
      const { toText, asked, send, text, view } = setup("en-US", `${inkBlock(other)}\n\n${NOTE}`);
      const root = document.getElementById("app")!;
      root.querySelectorAll(".pc-ink svg")[1].dispatchEvent(new MouseEvent("click", { bubbles: true }));
      [...root.querySelectorAll("button")].find((b) => b.textContent === "Turn into text")!.click();
      void toText;
      const moved = text().indexOf("Hello");
      view().dispatch({ changes: { from: moved, insert: "Typed meanwhile. " } });
      send({ type: "inkText", ref: asked()[0], lines: ["one"] });
      expect(text()).toBe(`${inkBlock(other)}\n\nTyped meanwhile. Hello\n\n${inkBlock(drawing)}\n\none\n\nworld`);
    });

    test("leaves the cursor where the user is typing", () => {
      const { toText, asked, send, text, view } = setup("en-US");
      toText();
      view().focus();
      view().dispatch({ changes: { from: 5, insert: "!" }, selection: { anchor: 6 }, userEvent: "input.type" });
      send({ type: "inkText", ref: asked()[0], lines: ["one"] });
      expect(text()).toContain("\n\none\n\nworld");
      expect(view().state.selection.main.head).toBe(6);
    });

    test("that never comes is said after half a minute, and the drawing can be tried again", () => {
      const { toText, asked, toast } = setup("en-US");
      toText();
      vi.advanceTimersByTime(29_000);
      expect(toast()).toBeUndefined();
      vi.advanceTimersByTime(2000);
      expect(toast()).toBe("This drawing could not be turned into text.");
      toText();
      expect(asked().length).toBe(2);
    });

    test("does nothing when the drawing was deleted or changed", () => {
      const { toText, button, asked, send, text } = setup("en-US");
      toText();
      button("Delete").click();
      const without = text();
      send({ type: "inkText", ref: asked()[0], lines: ["one"] });
      expect(text()).toBe(without);
    });

    test("does nothing when another note, or no note, is open", () => {
      const { toText, asked, send, open, text } = setup("en-US");
      toText();
      open("t2", NOTE);
      send({ type: "inkText", ref: asked()[0], lines: ["one"] });
      expect(text()).toBe(NOTE);
      send({ type: "home", recents: [] });
      send({ type: "inkText", ref: asked()[0], lines: ["one"] });
      send({ type: "inkText", ref: "never asked", lines: ["one"] });
    });

    test("does not reach under an open writing page", () => {
      const { toText, button, asked, send, text } = setup("en-US");
      toText();
      button("Edit").click();
      send({ type: "inkText", ref: asked()[0], lines: ["one"] });
      expect(text()).toBe(NOTE);
      button("Done").click();
      expect(text()).toBe(NOTE);
    });
  });

  describe("the menu", () => {
    const openLanguage = (app: ReturnType<typeof setup>) => {
      app.button("More").click();
      app.button("Handwriting language").click();
    };

    const pick = (app: ReturnType<typeof setup>, tag: string) => {
      const select = app.sheet()!.querySelector("select")!;
      select.value = tag;
      select.dispatchEvent(new Event("change"));
    };

    test("has nothing about it until it is on", () => {
      const app = setup();
      app.button("More").click();
      expect(app.button("Handwriting language")).toBeUndefined();
    });

    test("changes the language", () => {
      const app = setup("en-US");
      openLanguage(app);
      expect(app.sheet()!.querySelector("select")!.value).toBe("en-US");
      // The one that is on is here already.
      expect(app.button("Download this language").disabled).toBe(true);
      pick(app, "de");
      app.button("Download this language").click();
      expect(app.calls("turnOnInk")).toEqual(['turnOnInk("de")']);
      app.send({ type: "ink", language: "de" });
      expect(app.sheet()).toBeNull();
      expect(app.asked()).toEqual([]);
      expect(app.toast()).toBe("Handwriting is now read as German.");
    });

    test("a change that fails keeps the language that works", () => {
      const app = setup("en-US");
      openLanguage(app);
      pick(app, "de");
      app.button("Download this language").click();
      app.send({ type: "ink", language: "en-US", error: "download" });
      expect(app.sheet()!.querySelector("[role=alert]")!.textContent).toContain("Could not download");
      app.send({ type: "back" });
      app.toText();
      expect(app.asked().length).toBe(1);
    });

    test("turns it off, and the first sheet comes back", () => {
      const app = setup("en-US");
      openLanguage(app);
      app.button("Turn off").click();
      expect(app.calls("turnOffInk").length).toBe(1);
      app.send({ type: "ink", language: null });
      expect(app.sheet()).toBeNull();
      expect(app.toast()).toBe("Turning handwriting into text is off.");
      app.toText();
      expect(app.sheet()!.textContent).toContain("Google");
      expect(app.asked()).toEqual([]);
    });
  });
});
