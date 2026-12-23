import { markdownLanguage } from "../editor/setup";
import type { Drawing } from "./format";
import { RULE } from "./page";
import { bounds, writtenLines } from "./shape";

const tenth = (v: number) => Math.round(v * 10) / 10;

/**
 * What native needs to read a drawing (InkController.recognize): for each written line its width, its height and its
 * strokes, each as x, y, x, y… The height is that of a ruled line, from which the reader tells a capital from a small letter.
 */
export function inkRequest(drawing: Drawing): string {
  return JSON.stringify(writtenLines(drawing.strokes).map((strokes) => {
    const { top, bottom } = bounds(strokes);
    const height = Math.max(RULE, Math.ceil(bottom - top));
    const from = (top + bottom - height) / 2;
    return [drawing.width, height, strokes.map((stroke) => stroke.flatMap(({ x, y }) => [tenth(x), tenth(y - from)]))];
  }));
}

/** What a paragraph may hold and still read as it was written. An address becomes a link, as it does when it is typed. */
const PLAIN = new Set(["Document", "Paragraph", "Escape", "URL"]);
/** Stands above the text while it is looked at: at the very top, "---" would start the properties of a note. */
const ABOVE = "Above\n\n";

/**
 * The lines that were read, as one paragraph. A backslash goes only where the text would otherwise turn into
 * formatting, such as "# one", because backslashes show in the note.
 */
export function readText(lines: string[]): string {
  let text = lines.map((line) => line.trim()).filter(Boolean).join("\n").replace(/\\(?=[!-/:-@[-`{-~])/g, "\\\\");
  const { parser } = markdownLanguage().language;
  // Each round takes the first thing that is not plain text and puts one backslash in it.
  for (let rounds = text.length; rounds > 0; rounds--) {
    let at = -1;
    parser.parse(ABOVE + text).iterate({
      enter: (node) => {
        if (at >= 0 || node.to <= ABOVE.length) return false;
        if (PLAIN.has(node.name)) return true;
        at = node.from - ABOVE.length;
        const own = text.slice(at, node.to - ABOVE.length);
        // The mark that counts is not always the first character: "1.", a line under a heading, the line that makes a table.
        const inside = node.name === "OrderedList" ? own.search(/[.)]/) : node.name.startsWith("Setext") ? own.lastIndexOf("\n") + 1 : node.name === "Table" ? own.indexOf("-", own.indexOf("\n")) : 0;
        at += inside;
        return false;
      },
    });
    if (at < 0) break;
    text = text.slice(0, at) + "\\" + text.slice(at);
  }
  return text;
}
