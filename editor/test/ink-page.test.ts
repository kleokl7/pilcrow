import type { Drawing } from "../src/ink/format";
import { type WritingPage, createWritingPage } from "../src/ink/page";

const existing: Drawing = { width: 384, strokes: [[{ x: 10, y: 20, p: 128 }, { x: 60, y: 24, p: 128 }], [{ x: 80, y: 100, p: 200 }]] };

let page: WritingPage;
let log: [string, Drawing | null | undefined][];
let discard: (() => void) | null;
let room: number;

function open(drawing: Drawing | null = null, size = { width: 384, height: 700 }) {
  document.body.innerHTML = "";
  log = [];
  discard = null;
  room = Infinity;
  page = createWritingPage({
    drawing, width: 384, room: (size) => size <= room,
    onChange: (d) => log.push(["change", d]), onDone: (d) => log.push(["done", d]), onCancel: () => log.push(["cancel", undefined]),
    onFull: () => log.push(["full", undefined]), askDiscard: (yes) => (discard = yes),
  });
  const sheet = page.el.querySelector<HTMLElement>(".pc-write-sheet")!;
  sheet.getBoundingClientRect = () => ({ left: 0, top: 64, width: size.width, height: size.height, right: size.width, bottom: 64 + size.height, x: 0, y: 64, toJSON() {} });
  document.body.append(page.el);
  window.dispatchEvent(new Event("resize"));
  return sheet;
}
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

type Kind = "touch" | "pen" | "mouse";
/** A pointer on the sheet, in the units of a page that fits it exactly. */
function pointer(sheet: HTMLElement, type: Kind, id: number, more: PointerEventInit = {}) {
  const fire = (name: string, x: number, y: number, init: PointerEventInit = {}) =>
    sheet.dispatchEvent(new PointerEvent(name, {
      bubbles: true, cancelable: true, pointerId: id, pointerType: type, clientX: x, clientY: y + 64, buttons: 1, pressure: type === "pen" ? 0.8 : 1, ...more, ...init,
    }));
  return {
    down: (x: number, y: number) => fire("pointerdown", x, y),
    move: (x: number, y: number) => fire("pointermove", x, y),
    up: (x: number, y: number) => fire("pointerup", x, y, { buttons: 0, pressure: 0 }),
    cancel: () => fire("pointercancel", 0, 0),
  };
}
function draw(sheet: HTMLElement, type: Kind, ...points: [number, number][]) {
  const p = pointer(sheet, type, type === "pen" ? 9 : 1);
  p.down(...points[0]);
  for (const point of points.slice(1)) p.move(...point);
  p.up(...points[points.length - 1]);
}
const button = (label: string) => [...page.el.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === label)!;
const result = () => {
  button("Done").click();
  return log[log.length - 1][1]!;
};
const ends = (d: Drawing | null) => (d?.strokes ?? []).map((s) => [s[0].x, s[0].y, s[s.length - 1].x, s[s.length - 1].y]);

test("a finger writes, with an even line", () => {
  const sheet = open();
  draw(sheet, "touch", [10, 20], [50, 20], [50, 60]);
  const d = result();
  expect(d.width).toBe(384);
  expect(d.strokes).toEqual([[{ x: 10, y: 20, p: 128 }, { x: 50, y: 20, p: 128 }, { x: 50, y: 60, p: 128 }]]);
});

test("a pen writes with its pressure", () => {
  const sheet = open();
  draw(sheet, "pen", [10, 20], [50, 20]);
  expect(result().strokes[0][0].p).toBeGreaterThan(150);
});

test("a tap is a dot", () => {
  const sheet = open();
  draw(sheet, "touch", [10, 20]);
  expect(result().strokes).toEqual([[{ x: 10, y: 20, p: 128 }]]);
});

test("two fingers scroll and leave no mark", () => {
  const sheet = open({ width: 384, strokes: [[{ x: 1, y: 1500, p: 128 }]] });
  const a = pointer(sheet, "touch", 1), b = pointer(sheet, "touch", 2);
  a.down(100, 500);
  b.down(200, 500);
  for (const y of [450, 400, 300]) { a.move(100, y); b.move(200, y); }
  a.up(100, 300);
  b.up(200, 300);
  draw(sheet, "touch", [10, 0]);
  expect(ends(result())).toEqual([[1, 1500, 1, 1500], [10, 200, 10, 200]]);
});

test("a second finger does not throw away a line that is under way", () => {
  const sheet = open();
  const a = pointer(sheet, "touch", 1), b = pointer(sheet, "touch", 2);
  a.down(10, 10);
  a.move(60, 10);
  vi.advanceTimersByTime(400);
  b.down(300, 600);
  a.move(100, 10);
  a.up(100, 10);
  b.up(300, 600);
  expect(ends(result())).toEqual([[10, 10, 100, 10]]);
});

test("once a pen is used, a finger scrolls", () => {
  const sheet = open({ width: 384, strokes: [[{ x: 1, y: 1500, p: 128 }]] });
  draw(sheet, "pen", [10, 10], [20, 10]);
  vi.advanceTimersByTime(800);
  draw(sheet, "touch", [100, 500], [100, 400]);
  draw(sheet, "pen", [10, 0]);
  expect(ends(result())).toEqual([[1, 1500, 1, 1500], [10, 10, 20, 10], [10, 100, 10, 100]]);
});

test("a hand that rests on the page while the pen writes does not move it", () => {
  const sheet = open({ width: 384, strokes: [[{ x: 1, y: 1500, p: 128 }]] });
  draw(sheet, "pen", [10, 10], [20, 10]);
  const palm = pointer(sheet, "touch", 3);
  palm.down(300, 600);
  const pen = pointer(sheet, "pen", 9);
  pen.down(50, 50);
  palm.move(300, 500);
  pen.move(80, 50);
  palm.move(300, 400);
  pen.up(80, 50);
  palm.up(300, 400);
  expect(ends(result())[2]).toEqual([50, 50, 80, 50]);
});

test("marks of the hand just before the pen's first touch go away, older ones stay", () => {
  const sheet = open();
  draw(sheet, "touch", [10, 10], [20, 10]);
  vi.advanceTimersByTime(1500);
  draw(sheet, "touch", [300, 600]);
  const palm = pointer(sheet, "touch", 3);
  palm.down(310, 610);
  vi.advanceTimersByTime(200);
  draw(sheet, "pen", [50, 50], [60, 50]);
  palm.move(312, 612);
  palm.up(312, 612);
  expect(ends(result())).toEqual([[10, 10, 20, 10], [50, 50, 60, 50]]);
});

test("a touch that Android takes back leaves no mark", () => {
  const sheet = open();
  const p = pointer(sheet, "touch", 1);
  p.down(0, 300);
  p.move(40, 300);
  p.cancel();
  draw(sheet, "touch", [10, 10]);
  expect(result().strokes.length).toBe(1);
});

test("the eraser removes whole strokes, and undo brings them back in their place", () => {
  const sheet = open(existing);
  button("Eraser").click();
  expect(button("Eraser").getAttribute("aria-pressed")).toBe("true");
  draw(sheet, "touch", [30, 0], [30, 40]);
  page.flush();
  expect(log[log.length - 1][1]!.strokes).toEqual([existing.strokes[1]]);
  button("Undo").click();
  button("Pen").click();
  expect(result()).toEqual(existing);
});

test("a fast swipe of the eraser misses nothing on its way", () => {
  const sheet = open(existing);
  button("Eraser").click();
  draw(sheet, "touch", [35, 0], [35, 600]);
  expect(result().strokes.length).toBe(1);
});

test("the eraser end of a pen erases without choosing the eraser", () => {
  const sheet = open(existing);
  const p = pointer(sheet, "pen", 5, { buttons: 32 });
  p.down(80, 100);
  p.up(80, 100);
  expect(result().strokes).toEqual([existing.strokes[0]]);
});

test("undo and redo go stroke by stroke", () => {
  const sheet = open();
  expect(button("Undo").disabled).toBe(true);
  draw(sheet, "touch", [10, 10]);
  draw(sheet, "touch", [20, 20]);
  button("Undo").click();
  page.flush();
  expect(ends(log[log.length - 1][1]!)).toEqual([[10, 10, 10, 10]]);
  button("Redo").click();
  button("Undo").click();
  draw(sheet, "touch", [30, 30]);
  expect(button("Redo").disabled).toBe(true);
  expect(ends(result())).toEqual([[10, 10, 10, 10], [30, 30, 30, 30]]);
});

test("each stroke is reported soon after it, and nothing twice", () => {
  const sheet = open();
  draw(sheet, "touch", [10, 10]);
  draw(sheet, "touch", [20, 20]);
  expect(log).toEqual([]);
  vi.advanceTimersByTime(250);
  expect(log.length).toBe(1);
  expect(log[0][1]!.strokes.length).toBe(2);
  vi.advanceTimersByTime(5000);
  page.flush();
  expect(log.length).toBe(1);
});

test("leaving in the middle of a line reports the line so far", () => {
  const sheet = open();
  const p = pointer(sheet, "touch", 1);
  p.down(10, 10);
  p.move(90, 10);
  page.flush();
  expect(ends(log[0][1]!)).toEqual([[10, 10, 90, 10]]);
});

test("Done with nothing written, or everything erased, gives no drawing", () => {
  open();
  button("Done").click();
  expect(log).toEqual([["done", null]]);
  const sheet = open(existing);
  button("Eraser").click();
  draw(sheet, "touch", [30, 0], [30, 40]);
  draw(sheet, "touch", [80, 100]);
  button("Done").click();
  expect(log[log.length - 1]).toEqual(["done", null]);
});

test("Cancel asks only when something was written", () => {
  const sheet = open(existing);
  button("Cancel").click();
  expect(log).toEqual([["cancel", undefined]]);
  draw(sheet, "touch", [10, 10]);
  button("Undo").click();
  button("Cancel").click();
  expect(discard).toBeNull();
  draw(sheet, "touch", [10, 10]);
  button("Cancel").click();
  expect(log.filter(([name]) => name === "cancel").length).toBe(2);
  discard!();
  expect(log.filter(([name]) => name === "cancel").length).toBe(3);
});

test("a page wider than the screen is scaled to fit, and keeps its width", () => {
  const sheet = open({ width: 768, strokes: [[{ x: 700, y: 10, p: 128 }]] });
  draw(sheet, "touch", [192, 100]);
  const d = result();
  expect(d.width).toBe(768);
  expect(ends(d)[1]).toEqual([384, 200, 384, 200]);
});

test("a page narrower than the screen stands in the middle, and strokes stay on it", () => {
  const sheet = open(null, { width: 800, height: 700 });
  draw(sheet, "touch", [208 + 10, 10], [799, 10]);
  expect(ends(result())).toEqual([[10, 10, 384, 10]]);
});

test("a full note takes no more strokes and says so, and keeps what is there", () => {
  const sheet = open(existing);
  room = 0;
  draw(sheet, "touch", [10, 10], [20, 10]);
  expect(log).toEqual([["full", undefined]]);
  expect(result()).toEqual(existing);
});
