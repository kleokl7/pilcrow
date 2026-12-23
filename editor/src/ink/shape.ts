import type { Point, Stroke } from "./format";

/** How thick a line is with even pressure, in units of the page. */
const PEN = 2.3;
/** Pressure is drawn in this many steps, so that a drawing is a handful of paths and not one per point. */
const LEVELS = 8;
/** How far a line may move when points are left out, and how much its pressure may. */
const TOLERANCE = 0.3;
const PRESSURE_TOLERANCE = 24;

const levelOf = (p: number) => Math.min(LEVELS - 1, Math.floor((p / 256) * LEVELS));

/** Even pressure (level 4) draws PEN; the lightest about two thirds of it, the strongest a quarter more. */
export function strokeWidth(level: number): number {
  return PEN * (0.64 + 0.09 * level);
}

function distance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** The same line with fewer points (Ramer, Douglas and Peucker), as far as the eye can tell. */
export function simplify(stroke: Stroke): Stroke {
  if (stroke.length < 2) return stroke;
  const keep = new Uint8Array(stroke.length);
  keep[0] = keep[stroke.length - 1] = 1;
  const spans: [number, number][] = [[0, stroke.length - 1]];
  for (let span = spans.pop(); span; span = spans.pop()) {
    const [from, to] = span;
    const a = stroke[from];
    const b = stroke[to];
    let worst = 1;
    let at = -1;
    for (let i = from + 1; i < to; i++) {
      const even = a.p + ((b.p - a.p) * (i - from)) / (to - from);
      const off = Math.max(distance(stroke[i], a, b) / TOLERANCE, Math.abs(stroke[i].p - even) / PRESSURE_TOLERANCE);
      if (off > worst) {
        worst = off;
        at = i;
      }
    }
    if (at < 0) continue;
    keep[at] = 1;
    spans.push([from, at], [at, to]);
  }
  const out = stroke.filter((_, i) => keep[i]);
  const [first, last] = [out[0], out[out.length - 1]];
  return out.length === 2 && first.x === last.x && first.y === last.y ? [first] : out;
}

export interface Run {
  level: number;
  /** SVG path data, drawn with strokeWidth(level) and round ends. Canvas takes it too, as a Path2D. */
  d: string;
}

const n = (value: number) => String(Math.round(value * 100) / 100);

/** How far from a point the line may start to bend towards the next one. More would round off the corners of a box. */
const BEND = 2.5;

/**
 * A stroke as lines that bend at its points, cut where the thickness changes. Where points are close together, as in
 * small letters, the bends meet and the line is a smooth curve.
 */
export function runs(stroke: Stroke): Run[] {
  const [first] = stroke;
  // A line without a length has no round end on a canvas, so a dot gets a length nobody sees.
  if (stroke.length === 1) return [{ level: levelOf(first.p), d: `M${n(first.x)} ${n(first.y)}l.01 0` }];
  const out: Run[] = [];
  let x = first.x;
  let y = first.y;
  const add = (level: number, piece: string) => {
    const run = out[out.length - 1];
    if (run?.level === level) run.d += piece;
    else out.push({ level, d: `M${n(x)} ${n(y)}${piece}` });
  };
  for (let i = 1; i < stroke.length; i++) {
    const from = stroke[i - 1];
    const point = stroke[i];
    const next = stroke[i + 1];
    const level = levelOf((from.p + point.p) / 2);
    if (!next) {
      add(level, `L${n(point.x)} ${n(point.y)}`);
      break;
    }
    const before = Math.hypot(point.x - from.x, point.y - from.y);
    const after = Math.hypot(next.x - point.x, next.y - point.y);
    const back = before ? Math.min(0.5, BEND / before) : 0;
    const on = after ? Math.min(0.5, BEND / after) : 0;
    const endX = point.x + (next.x - point.x) * on;
    const endY = point.y + (next.y - point.y) * on;
    const straight = back < 0.5 ? `L${n(point.x + (from.x - point.x) * back)} ${n(point.y + (from.y - point.y) * back)}` : "";
    add(level, `${straight}Q${n(point.x)} ${n(point.y)} ${n(endX)} ${n(endY)}`);
    x = endX;
    y = endY;
  }
  return out;
}

export interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function bounds(strokes: Stroke[]): Bounds {
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const stroke of strokes) {
    for (const { x, y } of stroke) {
      if (x < box.left) box.left = x;
      if (x > box.right) box.right = x;
      if (y < box.top) box.top = y;
      if (y > box.bottom) box.bottom = y;
    }
  }
  return box;
}

/** True when a circle of radius `r` at (x, y) touches the drawn line. */
export function hits(stroke: Stroke, x: number, y: number, r: number): boolean {
  const spot = { x, y, p: 0 };
  const reach = r + strokeWidth(4) / 2;
  return stroke.some((point, i) => distance(spot, stroke[Math.max(0, i - 1)], point) <= reach);
}

/**
 * The strokes sorted into written lines, from top to bottom. Within a line they stay in the order they were
 * written, which is what recognition expects. Letters make the lines; dots, accents and underlines then go to the
 * line they are nearest to.
 */
export function writtenLines(strokes: Stroke[]): Stroke[][] {
  const items = strokes.map((stroke, order) => ({ stroke, order, box: bounds([stroke]) }));
  const height = (item: (typeof items)[number]) => item.box.bottom - item.box.top;
  const heights = items.map(height).filter((size) => size > 3).sort((a, b) => a - b);
  const usual = heights[heights.length >> 1] ?? 0;
  const letters = items.filter((item) => usual && height(item) >= usual * 0.45).sort((a, b) => middle(a) - middle(b));

  function middle(item: (typeof items)[number]) {
    return (item.box.top + item.box.bottom) / 2;
  }
  interface Line { items: typeof items; middle: number }
  const lines: Line[] = [];
  for (const item of letters) {
    const line = lines[lines.length - 1];
    // Letters of one line share their middle, give or take a tail or a slope. The next line is farther away than that.
    if (line && middle(item) - line.middle < usual * 0.75) {
      line.items.push(item);
      line.middle += (middle(item) - line.middle) / line.items.length;
    } else {
      lines.push({ items: [item], middle: middle(item) });
    }
  }
  const taken = new Set(letters);
  for (const item of items) {
    if (taken.has(item)) continue;
    const spot = middle(item);
    const near = lines.reduce<Line | null>((best, line) => (!best || Math.abs(line.middle - spot) < Math.abs(best.middle - spot) ? line : best), null);
    if (near) near.items.push(item);
    else lines.push({ items: [item], middle: spot });
  }
  return lines.map((line) => line.items.sort((a, b) => a.order - b.order).map((item) => item.stroke));
}
