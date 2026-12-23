import type { Point, Stroke } from "../src/ink/format";
import { bounds, hits, runs, simplify, strokeWidth, writtenLines } from "../src/ink/shape";
import { inkSvg } from "../src/ink/svg";

const at = (x: number, y: number, p = 128): Point => ({ x, y, p });
const between = (a: Point, b: Point, n = 10): Stroke => Array.from({ length: n + 1 }, (_, i) => at(a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n));

test("simplify keeps the ends and the corner, and drops what lies on the way", () => {
  const corner = [...between(at(0, 0), at(50, 0)), ...between(at(50, 0), at(50, 50)).slice(1)];
  expect(simplify(corner)).toEqual([at(0, 0), at(50, 0), at(50, 50)]);
});

test("simplify keeps a change of pressure on a straight line", () => {
  const s = [at(0, 0, 60), at(10, 0, 60), at(20, 0, 250), at(30, 0, 60)];
  expect(simplify(s)).toContainEqual(at(20, 0, 250));
});

test("simplify moves nothing by more than the eye can see", () => {
  const circle: Stroke = Array.from({ length: 200 }, (_, i) => at(100 + 40 * Math.cos(i / 32), 100 + 40 * Math.sin(i / 32)));
  const thin = simplify(circle);
  expect(thin.length).toBeLessThan(60);
  for (const p of circle) expect(hits(thin, p.x, p.y, 0.4 - strokeWidth(4) / 2)).toBe(true);
});

/** Points along the path that is really drawn. */
function drawn(stroke: Stroke): Point[] {
  const out: Point[] = [];
  for (const { d } of runs(stroke)) {
    let x = 0, y = 0;
    for (const [, name, numbers] of d.matchAll(/([MLQ])([^MLQ]*)/g)) {
      const v = numbers.trim().split(/[ ,]+/).map(Number);
      const [ex, ey] = v.slice(-2);
      const [cx, cy] = name === "Q" ? v : [(x + ex) / 2, (y + ey) / 2];
      if (name !== "M") for (let t = 0; t <= 1; t += 0.004) out.push(at((1 - t) ** 2 * x + 2 * t * (1 - t) * cx + t * t * ex, (1 - t) ** 2 * y + 2 * t * (1 - t) * cy + t * t * ey));
      [x, y] = [ex, ey];
    }
  }
  return out;
}
/** The farthest that any point of the original is from what is drawn. */
const strays = (original: Stroke) => {
  const path = drawn(simplify(original));
  return Math.max(...original.map((p) => Math.min(...path.map((q) => Math.hypot(p.x - q.x, p.y - q.y)))));
};

test("a drawn box keeps its corners and its straight sides", () => {
  const corners = [at(0, 0), at(170, 0), at(170, 35), at(0, 35), at(0, 0)];
  expect(strays(corners.slice(1).flatMap((c, i) => between(corners[i], c, 60)))).toBeLessThan(1.2);
});

test("small round letters and large circles are drawn as they were written", () => {
  for (const r of [3, 6, 15, 60]) {
    expect(strays(Array.from({ length: 120 }, (_, i) => at(100 + r * Math.cos(i / 19), 100 + r * Math.sin(i / 19)))), `radius ${r}`).toBeLessThan(0.7);
  }
});

test("a dot and a tap in place stay one point", () => {
  expect(simplify([at(5, 5)])).toEqual([at(5, 5)]);
  expect(simplify([at(5, 5), at(5, 5), at(5, 5)])).toEqual([at(5, 5)]);
});

test("runs draw an even stroke as one path, and a dot as a path with a length", () => {
  const even = runs(between(at(0, 0), at(30, 0), 3));
  expect(even.length).toBe(1);
  expect(even[0].d).toMatch(/^M0 0/);
  const dot = runs([at(5, 6)]);
  expect(dot.length).toBe(1);
  expect(dot[0].d).toBe("M5 6l.01 0");
});

test("more pressure draws a thicker line, a little", () => {
  const levels = runs([at(0, 0, 0), at(10, 0, 0), at(20, 0, 255), at(30, 0, 255)]).map((r) => r.level);
  expect(levels[0]).toBeLessThan(levels[levels.length - 1]);
  expect(strokeWidth(7)).toBeGreaterThan(strokeWidth(0));
  expect(strokeWidth(7) / strokeWidth(0)).toBeLessThan(3);
});

test("a thicker pen draws a thicker line at every pressure", () => {
  for (const level of [0, 4, 7]) expect(strokeWidth(level, 4.6)).toBeCloseTo(2 * strokeWidth(level));
});

test("simplify keeps the pen of a stroke", () => {
  const [first, ...rest] = between(at(0, 0), at(50, 0));
  expect(simplify([{ ...first, pen: 6 }, ...rest])[0].pen).toBe(6);
});

test("the eraser hits a thick line at its edge", () => {
  const thin = [at(0, 0), at(100, 0)];
  const thick = [{ ...thin[0], pen: 6 }, thin[1]];
  expect(hits(thin, 50, 7, 5)).toBe(false);
  expect(hits(thick, 50, 7, 5)).toBe(true);
});

test("a drawing in a note shows each pen in its own thickness", () => {
  const thin = [at(0, 0), at(100, 0)];
  const svg = inkSvg({ width: 384, strokes: [thin, [{ ...thin[0], pen: 6 }, thin[1]], thin] });
  expect([...svg.querySelectorAll("path")].map((path) => Number(path.getAttribute("stroke-width")))).toEqual([strokeWidth(4), strokeWidth(4, 6)]);
});

test("bounds go around all strokes", () => {
  expect(bounds([[at(5, 9)], between(at(-1, 20), at(30, 2))])).toEqual({ left: -1, top: 2, right: 30, bottom: 20 });
});

test("the eraser hits a stroke between its points, not beside it", () => {
  const s = [at(0, 0), at(100, 0)];
  expect(hits(s, 50, 4, 5)).toBe(true);
  expect(hits(s, 50, 20, 5)).toBe(false);
  expect(hits([at(10, 10)], 12, 10, 5)).toBe(true);
});

describe("written lines", () => {
  /** A word as strokes: letters 14 high on the line that ends at `base`, one of them with a tail below it. */
  const word = (x: number, base: number, letters = 4): Stroke[] =>
    Array.from({ length: letters }, (_, i) => between(at(x + i * 12, base - 14), at(x + i * 12 + 8, base + (i === 1 ? 9 : 0)), 4));

  test("two lines of words, also where a tail reaches down", () => {
    const one = word(0, 40), two = word(0, 72);
    expect(writtenLines([...one, ...two])).toEqual([one, two]);
  });
  test("they come from top to bottom, whatever was written first", () => {
    const one = word(0, 40), two = word(0, 80);
    expect(writtenLines([...two, ...one])).toEqual([one, two]);
  });
  test("a second column belongs to the same line", () => {
    const left = word(0, 40), right = word(200, 43);
    expect(writtenLines([...left, ...right])).toEqual([[...left, ...right]]);
  });
  test("a dot and an underline belong to the line they are nearest to", () => {
    const one = word(0, 40), two = word(0, 90);
    const dot = [at(20, 20)];
    const underline = between(at(0, 47), at(60, 47));
    expect(writtenLines([...one, ...two, dot, underline])).toEqual([[...one, dot, underline], two]);
  });
  test("nothing gives nothing, and one dot is a line", () => {
    expect(writtenLines([])).toEqual([]);
    expect(writtenLines([[at(3, 3)]])).toEqual([[[at(3, 3)]]]);
  });
});
