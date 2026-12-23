import { type Report, ahead } from "../src/ink/ahead";

/** Reports of a pen, 240 a second, from a place for each moment. The last one is at `end` ms. */
const pen = (where: (t: number) => [number, number], end = 60, pressure: (t: number) => number = () => 0.5): Report[] =>
  Array.from({ length: Math.round((end * 240) / 1000) + 1 }, (_, i) => {
    const t = (i * 1000) / 240;
    const [x, y] = where(t);
    return { x, y, pressure: pressure(t), t };
  });
const from = (trail: Report[], ms = 16) => {
  const last = trail[trail.length - 1];
  const tip = ahead(trail, ms);
  return { x: tip.x - last.x, y: tip.y - last.y };
};

test("a pen at an even speed is met where it will be", () => {
  const { x, y } = from(pen((t) => [10 + 0.3 * t, 20 + 0.1 * t]));
  expect(x).toBeCloseTo(4.8, 1);
  expect(y).toBeCloseTo(1.6, 1);
});

test("a pen that rests stays where it is", () => {
  expect(from(pen(() => [10, 20]))).toEqual({ x: 0, y: 0 });
});

test("one or two reports are too few to tell", () => {
  const trail = pen((t) => [t, 0]);
  expect(from(trail.slice(0, 1))).toEqual({ x: 0, y: 0 });
  expect(from(trail.slice(0, 2))).toEqual({ x: 0, y: 0 });
});

test("a pen that slows down is not run past", () => {
  // It comes to rest at x = 45, 60 ms after it began to slow down. This is 20 ms before that.
  const { x } = from(pen((t) => [45 - ((60 - t) ** 2) / 80, 0], 40));
  expect(x).toBeGreaterThan(0);
  expect(x).toBeLessThan(5);
});

test("in a sharp turn the line does not shoot on", () => {
  const there = (t: number): [number, number] => (t < 48 ? [0.4 * t, 0] : [0.4 * (96 - t), 0]);
  expect(Math.abs(from(pen(there, 60)).x)).toBeLessThan(3);
});

test("in the bend of a letter the line stays beside the one that is drawn by less than its own width", () => {
  // A loop of 10 units, a quarter of a line of writing, five times a second.
  const loop = (t: number): [number, number] => [5 * Math.cos(t / 32), 5 * Math.sin(t / 32)];
  for (let end = 40; end < 240; end += 5) {
    const { x, y } = ahead(pen(loop, end), 16);
    expect(Math.abs(Math.hypot(x, y) - 5)).toBeLessThan(2.3);
  }
});

test("a pen that is being lifted leaves no line past its end", () => {
  const lifts = (t: number) => (t < 48 ? 0.5 : (0.5 * (62 - t)) / 14);
  expect(Math.abs(from(pen((t) => [0.3 * t, 0], 60, lifts)).x)).toBeLessThan(0.5);
});

test("a finger, reported 60 times a second, is met too", () => {
  const trail = pen((t) => [0.3 * t, 0], 100).filter((_, i) => i % 4 === 0);
  expect(from(trail).x).toBeCloseTo(4.8, 1);
});

test("a pen that comes back after a rest is not judged by how it moved before", () => {
  const trail = [...pen((t) => [t, 0], 30), { x: 30, y: 0, pressure: 0.5, t: 500 }];
  expect(from(trail)).toEqual({ x: 0, y: 0 });
});

test("two reports of the same moment do no harm", () => {
  const trail = pen((t) => [0.3 * t, 0]).map((report) => ({ ...report, t: 5 }));
  expect(from(trail)).toEqual({ x: 0, y: 0 });
});
