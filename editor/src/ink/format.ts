/**
 * Handwriting as it is stored in a note: a fenced code block with one line of data.
 *
 *     ```handwriting
 *     v1 384 <stroke> <stroke> …
 *     ```
 *
 * "v1" is the version, 384 the width of the page it was written on. A stroke is base64url text: the first point's
 * x, y and pressure, then for each next point the difference in x and y and its pressure. Coordinates are tenths of a
 * unit, as zigzag variable-length integers; a pressure is one byte. A stroke of another pen than the usual one begins with
 * the thickness of its pen, in tenths of a unit, and a dot: "38.AAAA". Each stroke stands on its own, so one can be added or
 * taken out without touching the others.
 */
export interface Point {
  x: number;
  y: number;
  /** Pressure, 0 to 255. A finger writes with EVEN. */
  p: number;
  /** On the first point of a stroke: how thick its pen is, when that is not PEN. */
  pen?: number;
}
export type Stroke = Point[];
export interface Drawing {
  width: number;
  strokes: Stroke[];
}

export const EVEN = 128;
/** How thick a line of the usual pen is with even pressure, in units of the page. */
export const PEN = 2.3;
export const penOf = (stroke: Stroke): number => stroke[0]?.pen ?? PEN;
export const INK_INFO = "handwriting";
const VERSION = "v1";
const SCALE = 10;
const MAX_WIDTH = 5000;
/** The thickest pen, in tenths of a unit. */
const MAX_PEN = 200;
/** Farther than any page: a number beyond it is damage, not handwriting. */
const MAX_COORDINATE = 10_000_000;

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const VALUE = new Map([...ALPHABET].map((c, i) => [c.charCodeAt(0), i]));

function toText(bytes: number[]): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const left = bytes.length - i;
    out += ALPHABET[n >> 18] + ALPHABET[(n >> 12) & 63] + (left > 1 ? ALPHABET[(n >> 6) & 63] : "") + (left > 2 ? ALPHABET[n & 63] : "");
  }
  return out;
}

function toBytes(text: string): number[] | null {
  if (text.length % 4 === 1) return null;
  const out: number[] = [];
  let held = 0;
  let bits = 0;
  for (let i = 0; i < text.length; i++) {
    const value = VALUE.get(text.charCodeAt(i));
    if (value === undefined) return null;
    held = ((held << 6) | value) & 0xffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((held >> bits) & 255);
    }
  }
  return out;
}

/** A finished stroke never changes, so its text is made once: the whole drawing is written out after every stroke. */
const written = new WeakMap<Stroke, string>();

export function encodeStroke(stroke: Stroke): string {
  let text = written.get(stroke);
  if (text === undefined) written.set(stroke, (text = encode(stroke)));
  return text;
}

function encode(stroke: Stroke): string {
  const bytes: number[] = [];
  const int = (value: number) => {
    let n = value < 0 ? -value * 2 - 1 : value * 2;
    while (n > 127) {
      bytes.push((n % 128) | 128);
      n = Math.floor(n / 128);
    }
    bytes.push(n);
  };
  let lastX = 0;
  let lastY = 0;
  for (const point of stroke) {
    const x = Math.round(point.x * SCALE);
    const y = Math.round(point.y * SCALE);
    int(x - lastX);
    int(y - lastY);
    bytes.push(Math.max(0, Math.min(255, Math.round(point.p))));
    lastX = x;
    lastY = y;
  }
  const pen = stroke[0]?.pen;
  return (pen === undefined ? "" : Math.round(pen * SCALE) + ".") + toText(bytes);
}

/** Null when the text is not a stroke. */
export function decodeStroke(text: string): Stroke | null {
  const dot = text.indexOf(".");
  const pen = dot < 0 ? null : text.slice(0, dot);
  if (pen !== null && !(/^[1-9]\d{0,2}$/.test(pen) && Number(pen) <= MAX_PEN)) return null;
  const bytes = toBytes(text.slice(dot + 1));
  if (!bytes?.length) return null;
  let at = 0;
  const int = (): number => {
    let n = 0;
    for (let unit = 1; ; unit *= 128) {
      const byte = bytes[at++];
      if (byte === undefined || unit > 2 ** 35) return NaN;
      n += (byte & 127) * unit;
      if (byte < 128) return n % 2 ? -(n + 1) / 2 : n / 2;
    }
  };
  const stroke: Stroke = [];
  let x = 0;
  let y = 0;
  while (at < bytes.length) {
    x += int();
    y += int();
    const p = bytes[at++];
    if (p === undefined || !(Math.abs(x) <= MAX_COORDINATE && Math.abs(y) <= MAX_COORDINATE)) return null;
    stroke.push({ x: x / SCALE, y: y / SCALE, p });
  }
  if (pen !== null) stroke[0].pen = Number(pen) / SCALE;
  return stroke;
}

/** The line between the fences. */
export function inkData(drawing: Drawing): string {
  return [VERSION, Math.round(drawing.width), ...drawing.strokes.map(encodeStroke)].join(" ");
}

/** The whole block, without a line break after it. */
export function inkBlock(drawing: Drawing): string {
  return "```" + INK_INFO + "\n" + inkData(drawing) + "\n```";
}

/** Null when any part of the data cannot be read: a newer version, or damage. Then nobody may write it again either. */
export function parseInk(data: string): Drawing | null {
  const [version, size, ...parts] = data.split(" ");
  const width = /^\d{1,4}$/.test(size ?? "") ? Number(size) : 0;
  if (version !== VERSION || width < 1 || width > MAX_WIDTH || !parts.length) return null;
  const strokes: Stroke[] = [];
  for (const part of parts) {
    const stroke = decodeStroke(part);
    if (!stroke) return null;
    strokes.push(stroke);
  }
  return { width, strokes };
}

const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
/** Starts the data of a drawing, in this version of the format or a later one. */
const DATA = /^v\d+ \d/;

/**
 * The drawings of a note, as the numbers of their first and last line, counted from 0. They are looked up in the text and
 * not in the parsed note: the parser stops a while below the screen, and a drawing it has not reached has to be safe too.
 * A block of code above that is still open does not take a drawing. One that is a longer fence does: that is an example.
 */
export function inkLines(lines: string[]): [number, number][] {
  const out: [number, number][] = [];
  /** What closes the block of code this line is in, where that block began, and the drawings that seem to be in it. */
  let inside: { closes: RegExp; from: number; ink: boolean; held: [number, number][] } | null = null;
  for (let i = 0; i < lines.length; i++) {
    const open = FENCE.exec(lines[i]);
    if (!open) continue;
    const [, fence, info] = open;
    const closes = new RegExp(`^ {0,3}${fence[0]}{${fence.length},}[ \\t]*$`);
    // An indented one belongs to a list, and is code there.
    const ink = info.trim() === INK_INFO && lines[i][0] === fence[0];
    if (ink && DATA.test(lines[i + 1] ?? "") && closes.test(lines[i + 2] ?? "")) {
      const found: [number, number] = [i, i + 2];
      if (inside) inside.ink = false;
      // By the rules of Markdown the end of the drawing would also end the block around it.
      if (!inside || inside.closes.test(lines[i + 2])) out.push(found);
      else inside.held.push(found);
      i += 2;
    } else if (inside) {
      if (!inside.closes.test(lines[i])) continue;
      // Something else than data between the fences: a drawing that was damaged.
      if (inside.ink && i - inside.from > 1) out.push([inside.from, i]);
      inside = null;
    } else if (fence[0] !== "`" || !info.includes("`")) {
      inside = { closes, from: i, ink, held: [] };
    }
  }
  if (inside) out.push(...inside.held);
  return out;
}

/** `text` with each handwriting block replaced, for places that show or count a note's words outside the editor. */
export function foldInk(text: string, instead: string): string {
  if (!text.includes(INK_INFO)) return text;
  const lines = text.split("\n");
  for (const [from, to] of inkLines(lines).reverse()) lines.splice(from, to - from + 1, instead);
  return lines.join("\n");
}
