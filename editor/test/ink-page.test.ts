import type { Drawing } from "../src/ink/format";
import { type WritingPage, createWritingPage } from "../src/ink/page";

const existing: Drawing = { width: 384, strokes: [[{ x: 10, y: 20, p: 128 }, { x: 60, y: 24, p: 128 }], [{ x: 80, y: 100, p: 200 }]] };

let page: WritingPage;
let log: [string, Drawing | null | undefined][];
let discard: (() => void) | null;
let room: number;
let pens: number[];

function open(drawing: Drawing | null = null, size = { width: 384, height: 700 }, pen = 2.3) {
  document.body.innerHTML = "";
  log = [];
  discard = null;
  room = Infinity;
  pens = [];
  page = createWritingPage({
    pen, onPen: (size) => pens.push(size),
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

test("two fingers at different heights scroll without a jump", () => {
  const sheet = open({ width: 384, strokes: [[{ x: 10, y: 2000, p: 128 }]] });
  const [a, b] = [pointer(sheet, "touch", 1), pointer(sheet, "touch", 2)];
  a.down(100, 600);
  b.down(200, 200);
  a.move(100, 590);
  b.move(200, 190);
  // Both came 10 up, so the page did too: a dot at the top of the screen is 10 down the page.
  vi.advanceTimersByTime(200);
  a.up(100, 590);
  b.up(200, 190);
  vi.advanceTimersByTime(3000);
  draw(sheet, "pen", [50, 0]);
  const last = result().strokes.pop()!;
  expect(last[0].y).toBeGreaterThan(9);
  expect(last[0].y).toBeLessThan(40);
});

test("with the eraser too, two fingers scroll and take nothing away", () => {
  const long: Drawing = { width: 384, strokes: Array.from({ length: 40 }, (_, i) => [{ x: 10, y: i * 50, p: 128 }, { x: 370, y: i * 50, p: 128 }]) };
  const sheet = open(long);
  button("Eraser").click();
  const [a, b] = [pointer(sheet, "touch", 1), pointer(sheet, "touch", 2)];
  a.down(100, 600);
  a.move(100, 598);
  b.down(200, 600);
  for (let y = 590; y > 100; y -= 20) {
    a.move(100, y);
    b.move(200, y);
  }
  a.up(100, 100);
  b.up(200, 100);
  expect((button("Undo") as HTMLButtonElement).disabled).toBe(true);
  button("Pen").click();
  draw(sheet, "pen", [50, 10]);
  const { strokes } = result();
  expect(strokes.slice(0, 40)).toEqual(long.strokes);
  expect(strokes[40][0].y).toBeGreaterThan(300);
});

test("with the eraser, what the resting hand took comes back when the pen arrives, and the pen erases", () => {
  const sheet = open(existing);
  button("Eraser").click();
  const hand = pointer(sheet, "touch", 1);
  hand.down(80, 100);
  draw(sheet, "pen", [30, 10], [30, 40]);
  hand.up(80, 100);
  expect(result().strokes).toEqual([existing.strokes[1]]);
});

test("a hand that touched and left just before the pen erases nothing either", () => {
  const sheet = open(existing);
  button("Eraser").click();
  draw(sheet, "touch", [80, 100]);
  draw(sheet, "pen", [30, 10], [30, 40]);
  expect(result().strokes).toEqual([existing.strokes[1]]);
});

test("a finger's erasing that Android takes back is undone", () => {
  const sheet = open(existing);
  button("Eraser").click();
  const hand = pointer(sheet, "touch", 1);
  hand.down(80, 100);
  hand.cancel();
  expect((button("Undo") as HTMLButtonElement).disabled).toBe(true);
  expect(result().strokes).toEqual(existing.strokes);
});

test("a pen's line that is cut short is kept", () => {
  const sheet = open();
  const pen = pointer(sheet, "pen", 9);
  pen.down(10, 20);
  pen.move(60, 20);
  pen.cancel();
  expect(ends(result())).toEqual([[10, 20, 60, 20]]);
});

test("each sign of a resting hand is enough by itself", () => {
  // Down while the pen writes.
  let sheet = open({ width: 384, strokes: [[{ x: 10, y: 2000, p: 128 }]] });
  const pen = pointer(sheet, "pen", 9);
  pen.down(10, 200);
  vi.advanceTimersByTime(5000);
  const hand = pointer(sheet, "touch", 1);
  hand.down(300, 600);
  pen.move(20, 200);
  pen.up(20, 200);
  hand.move(300, 300);
  hand.up(300, 300);
  draw(sheet, "pen", [30, 200], [40, 200]);
  expect(ends(result()).slice(1)).toEqual([[10, 200, 20, 200], [30, 200, 40, 200]]);
  page.destroy();
  // Down between two strokes of the pen.
  sheet = open({ width: 384, strokes: [[{ x: 10, y: 2000, p: 128 }]] });
  draw(sheet, "pen", [10, 200], [20, 200]);
  const late = pointer(sheet, "touch", 1);
  late.down(300, 600);
  late.move(300, 300);
  late.up(300, 300);
  draw(sheet, "pen", [30, 200], [40, 200]);
  expect(ends(result()).pop()).toEqual([30, 200, 40, 200]);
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

const row = () => page.el.querySelector<HTMLElement>(".pc-write-row");

test("the pen button offers four thicknesses, and the one chosen is for the strokes that follow", () => {
  const sheet = open(existing);
  expect(row()).toBeNull();
  button("Pen").click();
  expect(button("Pen").getAttribute("aria-expanded")).toBe("true");
  expect([...row()!.querySelectorAll("button")].map((b) => [b.textContent, b.getAttribute("aria-pressed")])).toEqual([["Fine", "false"], ["Medium", "true"], ["Thick", "false"], ["Extra thick", "false"]]);
  button("Thick").click();
  expect(row()).toBeNull();
  expect(pens).toEqual([3.8]);
  draw(sheet, "touch", [10, 200], [60, 200]);
  button("Pen").click();
  expect(button("Thick").getAttribute("aria-pressed")).toBe("true");
  button("Medium").click();
  draw(sheet, "touch", [10, 300]);
  expect(result().strokes).toEqual([...existing.strokes, [{ x: 10, y: 200, p: 128, pen: 3.8 }, { x: 60, y: 200, p: 128 }], [{ x: 10, y: 300, p: 128 }]]);
});

test("a page opens with the pen that was chosen last", () => {
  const sheet = open(null, undefined, 6);
  draw(sheet, "touch", [10, 10]);
  button("Pen").click();
  expect(button("Extra thick").getAttribute("aria-pressed")).toBe("true");
  expect(result().strokes[0][0].pen).toBe(6);
});

test("writing puts the row away and loses no stroke, and so do the buttons", () => {
  const sheet = open();
  button("Pen").click();
  draw(sheet, "touch", [10, 10], [40, 10]);
  expect(row()).toBeNull();
  button("Pen").click();
  button("Pen").click();
  expect(row()).toBeNull();
  button("Pen").click();
  button("Undo").click();
  expect(row()).toBeNull();
  button("Redo").click();
  expect(ends(result())).toEqual([[10, 10, 40, 10]]);
});

test("the hand that holds the pen does not put the row away", () => {
  const sheet = open();
  draw(sheet, "pen", [10, 10], [40, 10]);
  vi.advanceTimersByTime(5000);
  button("Pen").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 9, pointerType: "pen" }));
  button("Pen").click();
  draw(sheet, "touch", [300, 600], [302, 601]);
  expect(row()).not.toBeNull();
  vi.advanceTimersByTime(5000);
  draw(sheet, "touch", [300, 600], [302, 601]);
  expect(row()).toBeNull();
  expect(result().strokes.length).toBe(1);
});

test("the eraser takes one stroke, or the whole page as one step", () => {
  const sheet = open(existing);
  button("Eraser").click();
  expect([...row()!.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["One stroke", "Whole page"]);
  button("One stroke").click();
  expect(row()).toBeNull();
  draw(sheet, "touch", [80, 100]);
  page.flush();
  expect(log[log.length - 1][1]!.strokes).toEqual([existing.strokes[0]]);
  button("Undo").click();
  button("Eraser").click();
  button("Whole page").click();
  expect(row()).toBeNull();
  page.flush();
  expect(log[log.length - 1][1]).toBeNull();
  // There is nothing left to erase, so the pen is next.
  expect(button("Pen").getAttribute("aria-pressed")).toBe("true");
  button("Undo").click();
  expect(result()).toEqual(existing);
});

test("clearing the page takes the line under way too, and undo brings back all of it", () => {
  const sheet = open(existing);
  const p = pointer(sheet, "touch", 1);
  p.down(10, 300);
  p.move(60, 300);
  button("Eraser").click();
  button("Whole page").click();
  p.up(60, 300);
  page.flush();
  expect(log[log.length - 1][1]).toBeNull();
  button("Undo").click();
  page.flush();
  expect(ends(log[log.length - 1][1]!)).toEqual([...ends(existing), [10, 300, 60, 300]]);
});

test("an empty page cannot be cleared", () => {
  open();
  button("Eraser").click();
  expect(button("Whole page").disabled).toBe(true);
  expect(button("One stroke").disabled).toBe(false);
});

test("the back button closes the row first, and then the page", () => {
  open(existing);
  button("Eraser").click();
  page.back();
  expect(row()).toBeNull();
  expect(log).toEqual([]);
  page.back();
  expect(log).toEqual([["done", existing]]);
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

test("a page narrower than the screen stands in the middle, and only what begins on it is written", () => {
  const sheet = open(null, { width: 800, height: 700 });
  draw(sheet, "touch", [208 + 10, 10], [799, 10]);
  // Words beside the page would all end up as one mark on its edge.
  draw(sheet, "touch", [60, 100], [180, 120]);
  draw(sheet, "pen", [650, 100], [780, 120]);
  // A line that begins a hair beside the edge is meant for the page.
  draw(sheet, "pen", [204, 200], [260, 200]);
  expect(ends(result())).toEqual([[0, 200, 52, 200]]);
});

test("beside the page a finger scrolls", () => {
  const sheet = open({ width: 384, strokes: [[{ x: 10, y: 2000, p: 128 }]] }, { width: 800, height: 700 });
  draw(sheet, "touch", [60, 600], [60, 500], [60, 400]);
  draw(sheet, "pen", [208 + 50, 10], [208 + 90, 10]);
  expect(result().strokes[1][0].y).toBeGreaterThan(150);
});

test("a full note takes no more strokes and says so, and keeps what is there", () => {
  const sheet = open(existing);
  room = 0;
  draw(sheet, "touch", [10, 10], [20, 10]);
  expect(log).toEqual([["full", undefined]]);
  expect(result()).toEqual(existing);
});

test("a full note can still be read: a finger scrolls it", () => {
  const long: Drawing = { width: 384, strokes: [[{ x: 10, y: 10, p: 128 }], [{ x: 10, y: 2000, p: 128 }]] };
  const sheet = open(long);
  room = 0;
  draw(sheet, "touch", [100, 600], [100, 500], [100, 300]);
  room = Infinity;
  draw(sheet, "pen", [50, 10]);
  expect(result().strokes[2][0].y).toBeGreaterThan(250);
});

test("a page that was open before the note was full stops taking strokes", () => {
  const sheet = open();
  draw(sheet, "pen", [10, 10], [20, 10]);
  room = 0;
  draw(sheet, "pen", [30, 10], [40, 10]);
  expect(log.filter(([name]) => name === "full").length).toBe(1);
  expect(result().strokes.length).toBe(1);
});

describe("the line runs a little ahead of the pen", () => {
  /** What stands on the canvas for the guess: the ends of its lines, in units of the page. */
  let shown: { x: number; y: number }[];
  const real = HTMLCanvasElement.prototype.getContext;
  beforeEach(() => {
    shown = [];
    vi.stubGlobal("Path2D", class { constructor(readonly d = "") {} });
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
      const tip = this.classList.contains("pc-write-tip");
      return new Proxy({} as Record<string, unknown>, {
        get: (_, name) => (path?: { d: string }) => {
          if (!tip) return;
          if (name === "clearRect") shown = [];
          const [x, y] = name === "stroke" ? path!.d.match(/-?[\d.]+ -?[\d.]+$/)![0].split(" ").map(Number) : [];
          if (name === "stroke") shown.push({ x, y });
        },
        set: () => true,
      });
    } as unknown as typeof real;
  });
  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = real;
    vi.unstubAllGlobals();
  });
  /** A pen that goes to the right by 0.5 a millisecond, reported every 8 ms. */
  function write(sheet: HTMLElement, until = 80) {
    const fire = (name: string, t: number, pressure = 0.5) => {
      const event = new PointerEvent(name, { bubbles: true, pointerId: 9, pointerType: "pen", clientX: 10 + t / 2, clientY: 100, buttons: 1, pressure });
      Object.defineProperty(event, "timeStamp", { value: 1000 + t });
      sheet.dispatchEvent(event);
    };
    fire("pointerdown", 0);
    for (let t = 8; t <= until; t += 8) fire("pointermove", t);
    return { up: () => fire("pointerup", until, 0) };
  }

  test("while it moves", () => {
    write(open());
    expect(shown.length).toBe(1);
    expect(shown[0].x).toBeGreaterThan(50 + 6);
    expect(shown[0].x).toBeLessThan(50 + 9);
  });

  test("and not once it is lifted, and the note never gets what was only a guess", () => {
    write(open()).up();
    expect(shown).toEqual([]);
    expect(ends(result())).toEqual([[10, 36, 50, 36]]);
  });

  test("and not when it stays where it is and has nothing more to report", () => {
    write(open());
    vi.advanceTimersByTime(100);
    expect(shown).toEqual([]);
  });

  test("and not past the edge of the page", () => {
    write(open(), 740);
    for (const { x } of shown) expect(x).toBeLessThanOrEqual(384);
  });
});
