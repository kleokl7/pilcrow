import { h } from "../ui/dom";
import { MEMORY, type Report, ahead } from "./ahead";
import { EVEN, type Drawing, PEN, type Point, type Stroke, encodeStroke, penOf } from "./format";
import { bounds, hits, runs, simplify, strokeWidth } from "./shape";

export interface WritingPageOptions {
  /** The drawing to go on with, or null for an empty page. */
  drawing: Drawing | null;
  /** How wide an empty page is, in CSS pixels. A drawing keeps the width it was made with. */
  width: number;
  /** The thickness of the pen that was chosen last. */
  pen: number;
  onPen(pen: number): void;
  /** Whether the note still has room when the drawing takes this many bytes. */
  room(size: number): boolean;
  /** The page as it is now, soon after each stroke. Null when nothing is on it. */
  onChange(drawing: Drawing | null): void;
  onDone(drawing: Drawing | null): void;
  /** Everything since the page was opened is to be forgotten. */
  onCancel(): void;
  /** Asks whether what was written may be thrown away. */
  askDiscard(discard: () => void): void;
  onFull(): void;
}

export interface WritingPage {
  el: HTMLElement;
  /** What the back button of the phone does: closes the row of choices, or else what Done does. */
  back(): void;
  /** Reports what is still waiting, a line that is under way included. Call when the app leaves the screen. */
  flush(): void;
  destroy(): void;
}

/** The longest a stroke waits before it is reported, as for typed text (setup.ts). */
const REPORT_MS = 250;
/** Marks a hand made this long before the pen came down are the hand's, not the writer's. */
const PALM_MS = 1000;
/** A touch this soon after the pen was near is the hand that holds it. */
const REST_MS = 500;
/** A second finger this soon after the first means both came to scroll. */
const PINCH_MS = 220;
/** Distance between the ruled lines, and from the top to the first. */
export const RULE = 40;
const ERASER = 9;
/** A line that begins this far beside the page still belongs to it. */
const EDGE = 14;
/** The pens to choose from: their names and how thick they are, in units of the page. */
export const PENS: [string, number][] = [["Fine", 1.4], ["Medium", PEN], ["Thick", 3.8], ["Extra thick", 6]];
/** Points closer together than this say nothing new. */
const NEAR = 0.6;
/** How far ahead of the pen the line is drawn. */
const AHEAD_MS = 16;
/** A pen that reports nothing for this long is resting, and the line goes back to it. */
const STILL_MS = 50;

/** pointerdown and pointermove report these in `buttons` for the eraser end of a pen and for the button on its side. */
const ERASER_BUTTONS = 32 | 2;

const face = (paths: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const PEN_ICON = face('<path d="M4 20l1.2-4.6L15.6 5a2 2 0 0 1 2.8 0l.6.6a2 2 0 0 1 0 2.8L8.6 18.8z"/><path d="M13.6 7l3.4 3.4"/>');
const ERASER_ICON = face('<path d="M8.5 19.5l-4-4a1.8 1.8 0 0 1 0-2.6l8.4-8.4a1.8 1.8 0 0 1 2.6 0l4 4a1.8 1.8 0 0 1 0 2.6l-8.4 8.4z"/><path d="M9 8.5l6.5 6.5M8.5 19.5H20"/>');
const PAGE_ICON = face('<path d="M6.5 3.5h7.5l4 4v13H6.5z"/><path d="M10 11l5 5M15 11l-5 5"/>');
const STROKE_ICON = face('<path d="M4 15c3-6 5-8 6.5-6.5S9 15 11 15.5s4-6 5.5-5 0 4 3.5 3.5"/>');
const UNDO_ICON = face('<path d="M8 5L4 9l4 4"/><path d="M4.5 9H14a5 5 0 0 1 0 10h-3"/>');
const REDO_ICON = face('<path d="M16 5l4 4-4 4"/><path d="M19.5 9H10a5 5 0 0 0 0 10h3"/>');

/** A stroke that came or went, and its place among the others. */
interface Change {
  at: number;
  stroke: Stroke;
  added: boolean;
}

/** A path of a finished stroke, ready to draw, with the part of the page it is on. */
interface Inked {
  top: number;
  bottom: number;
  paths: { width: number; path: Path2D }[];
}

/**
 * The page to write on. It fills the screen and scrolls by itself: the browser cannot tell a finger that writes from
 * one that scrolls, and once a pen is used the finger only scrolls.
 */
export function createWritingPage(opts: WritingPageOptions): WritingPage {
  const width = opts.drawing?.width ?? Math.max(1, Math.round(opts.width));
  const first: Stroke[] = opts.drawing?.strokes ?? [];
  let strokes: Stroke[] = [...first];
  let past: Change[][] = [];
  let future: Change[][] = [];
  let erasing = false;
  let size = strokes.reduce((sum, stroke) => sum + encodeStroke(stroke).length + 1, 0);

  // ---- The screen ----

  const paper = h("canvas", { class: "pc-write-canvas" });
  const wet = h("canvas", { class: "pc-write-canvas" });
  const tip = h("canvas", { class: "pc-write-canvas pc-write-tip" });
  const sheet = h("div", { class: "pc-write-sheet", role: "img", "aria-label": "Writing area" }, paper, wet, tip);
  const textButton = (label: string, cls: string, run: () => void) => {
    const button = h("button", { type: "button", class: cls }, label);
    button.addEventListener("click", run);
    return button;
  };
  const tool = (label: string, markup: string, run: () => void) => {
    const button = h("button", { type: "button", class: "pc-write-tool", "aria-label": label, title: label });
    button.innerHTML = markup;
    button.addEventListener("click", run);
    return button;
  };
  /** The choices of the pen or the eraser, above the buttons. The row lies over the page, which keeps its size. */
  let row: { el: HTMLElement; of: HTMLElement } | null = null;
  const closeRow = (): boolean => {
    if (!row) return false;
    row.el.remove();
    row.of.setAttribute("aria-expanded", "false");
    row = null;
    return true;
  };
  const openRow = (of: HTMLElement, label: string, choices: HTMLElement[]) => {
    row = { el: h("div", { class: "pc-write-row", role: "group", "aria-label": label }, ...choices), of };
    of.setAttribute("aria-expanded", "true");
    tools.append(row.el);
  };
  const choice = (label: string, markup: string, on: boolean | null, run: () => void) => {
    const button = h("button", { type: "button", class: "pc-write-choice" });
    button.innerHTML = markup;
    button.append(h("span", {}, label));
    if (on !== null) button.setAttribute("aria-pressed", String(on));
    button.addEventListener("click", () => {
      closeRow();
      run();
    });
    return button;
  };
  /** The thickness of the pen for the strokes to come. */
  let chosen = PENS.some(([, thick]) => thick === opts.pen) ? opts.pen : PEN;
  const choosePen = () => {
    const open = row?.of === penTool;
    closeRow();
    choose(false);
    if (open) return;
    openRow(penTool, "Thickness", PENS.map(([label, thick]) =>
      choice(label, `<svg viewBox="0 0 44 24" aria-hidden="true"><path d="M6 14c5-8 9-8 13-2s9 6 19-3" style="stroke-width:${thick}"/></svg>`, thick === chosen, () => {
        chosen = thick;
        opts.onPen(thick);
      })));
  };
  const chooseEraser = () => {
    const open = row?.of === eraserTool;
    closeRow();
    choose(true);
    if (open) return;
    const clear = choice("Whole page", PAGE_ICON, null, clearPage);
    clear.disabled = !strokes.length;
    openRow(eraserTool, "Eraser", [choice("One stroke", STROKE_ICON, true, () => {}), clear]);
  };
  const choose = (eraser: boolean) => {
    erasing = eraser;
    penTool.setAttribute("aria-pressed", String(!eraser));
    eraserTool.setAttribute("aria-pressed", String(eraser));
  };
  const penTool = tool("Pen", PEN_ICON, choosePen);
  const eraserTool = tool("Eraser", ERASER_ICON, chooseEraser);
  const undoTool = tool("Undo", UNDO_ICON, () => step(past, future, false));
  const redoTool = tool("Redo", REDO_ICON, () => step(future, past, true));
  choose(false);
  for (const button of [penTool, eraserTool]) button.setAttribute("aria-expanded", "false");
  const tools = h("div", { class: "pc-write-tools", role: "toolbar", "aria-label": "Writing tools" }, penTool, eraserTool, h("i"), undoTool, redoTool);
  const el = h("div", { class: "pc-write", role: "dialog", "aria-modal": "true", "aria-label": "Handwriting" },
    h("header", { class: "pc-write-head" }, textButton("Cancel", "pc-write-cancel", cancel), h("h2", {}, "Handwriting"), textButton("Done", "pc-write-done", done)),
    sheet,
    tools,
  );

  // ---- Drawing ----

  /** Where the page is on the screen: its size there, the space left of it, and how far it is scrolled, in its own units. */
  let box = { left: 0, top: 0, width, height: 600 };
  let scale = 1;
  let margin = 0;
  let scroll = 0;
  let ratio = 1;
  let colours = { ink: "#000", rule: "#ddd", beside: "#eee" };
  const inked = new WeakMap<Stroke, Inked>();

  const measure = () => {
    const rect = sheet.getBoundingClientRect();
    box = { left: rect.left, top: rect.top, width: rect.width || width, height: rect.height || 600 };
    scale = Math.min(1, box.width / width);
    margin = (box.width - width * scale) / 2;
    ratio = window.devicePixelRatio || 1;
    const style = getComputedStyle(el);
    colours = { ink: style.color, rule: style.getPropertyValue("--rule").trim() || "#ddd", beside: style.getPropertyValue("--surface").trim() || "#eee" };
    for (const canvas of [paper, wet, tip]) {
      canvas.width = Math.round(box.width * ratio);
      canvas.height = Math.round(box.height * ratio);
    }
    paint();
  };

  /** The canvas, set to the units of the page. */
  const surface = (canvas: HTMLCanvasElement, clear: boolean): CanvasRenderingContext2D | null => {
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.setTransform(1, 0, 0, 1, 0, 0);
    if (clear) context.clearRect(0, 0, canvas.width, canvas.height);
    context.setTransform(ratio * scale, 0, 0, ratio * scale, ratio * margin, -ratio * scale * scroll);
    context.lineCap = context.lineJoin = "round";
    context.strokeStyle = colours.ink;
    return context;
  };

  const inkOf = (stroke: Stroke): Inked => {
    let ready = inked.get(stroke);
    if (!ready) {
      const { top, bottom } = bounds([stroke]);
      const thick = penOf(stroke);
      ready = { top: top - thick, bottom: bottom + thick, paths: runs(stroke).map(({ level, d }) => ({ width: strokeWidth(level, thick), path: new Path2D(d) })) };
      inked.set(stroke, ready);
    }
    return ready;
  };
  const paintStroke = (context: CanvasRenderingContext2D, stroke: Stroke) => {
    const ink = inkOf(stroke);
    if (ink.bottom < scroll || ink.top > scroll + box.height / scale) return;
    for (const { width: thick, path } of ink.paths) {
      context.lineWidth = thick;
      context.stroke(path);
    }
  };

  const paint = () => {
    const context = surface(paper, true);
    if (!context) return;
    const height = box.height / scale;
    if (margin > 0.5) {
      const side = margin / scale;
      context.fillStyle = colours.beside;
      context.fillRect(-side, scroll, side, height);
      context.fillRect(width, scroll, side, height);
    }
    context.strokeStyle = colours.rule;
    context.lineWidth = 1 / scale;
    context.beginPath();
    for (let y = Math.max(1, Math.floor(scroll / RULE)) * RULE; y < scroll + height; y += RULE) {
      context.moveTo(0, y);
      context.lineTo(width, y);
    }
    context.stroke();
    context.strokeStyle = colours.ink;
    for (const stroke of strokes) paintStroke(context, stroke);
    if (line) paintWet(0);
  };

  /** Adds what is new of the line under way, from point `from` on. */
  const paintWet = (from: number) => {
    const context = surface(wet, from === 0);
    if (!context || !line) return;
    const thick = penOf(line.points);
    for (const { level, d } of runs(line.points.slice(Math.max(0, from - 2)))) {
      context.lineWidth = strokeWidth(level, thick);
      context.stroke(new Path2D(d));
    }
  };

  let still: ReturnType<typeof setTimeout> | undefined;
  /** Draws the line on to where the pen is by the time this is seen. It is only a guess, so it has a canvas of its own. */
  const paintTip = () => {
    clearTimeout(still);
    const context = surface(tip, true);
    if (!context || !line) return;
    const { x, y } = ahead(line.trail, AHEAD_MS);
    const last = line.trail[line.trail.length - 1];
    if (Math.hypot(x - last.x, y - last.y) < NEAR) return;
    const end = line.points.slice(-2);
    for (const { level, d } of runs([...end, { x: Math.max(0, Math.min(width, x)), y: Math.max(0, y), p: end[end.length - 1].p }])) {
      context.lineWidth = strokeWidth(level, penOf(line.points));
      context.stroke(new Path2D(d));
    }
    still = setTimeout(() => surface(tip, true), STILL_MS);
  };
  /** The line under way is over, one way or the other. */
  const wipe = () => {
    clearTimeout(still);
    surface(wet, true);
    surface(tip, true);
  };

  // ---- Changes ----

  let timer: ReturnType<typeof setTimeout> | null = null;
  const drawing = (): Drawing | null => (strokes.length ? { width, strokes: [...strokes] } : null);
  const report = () => {
    timer = null;
    opts.onChange(drawing());
  };
  const changed = () => {
    undoTool.disabled = !past.length;
    redoTool.disabled = !future.length;
    if (timer === null) timer = setTimeout(report, REPORT_MS);
  };
  const apply = ({ at, stroke, added }: Change, forward: boolean) => {
    const bytes = encodeStroke(stroke).length + 1;
    if (added === forward) {
      strokes.splice(at, 0, stroke);
      size += bytes;
    } else {
      strokes.splice(at, 1);
      size -= bytes;
    }
  };
  /** Takes the last step from one pile, does or undoes it, and puts it on the other. */
  function step(from: Change[][], to: Change[][], forward: boolean) {
    closeRow();
    finish();
    const changes = from.pop();
    if (!changes) return;
    for (const change of forward ? changes : [...changes].reverse()) apply(change, forward);
    to.push(changes);
    changed();
    scrollTo(scroll);
    paint();
  }
  const did = (changes: Change[]) => {
    past.push(changes);
    future.length = 0;
    changed();
  };
  undoTool.disabled = redoTool.disabled = true;
  /** One step, so Undo brings everything back. */
  function clearPage() {
    finish();
    const changes = strokes.map((stroke, at): Change => ({ at, stroke, added: false })).reverse();
    for (const change of changes) apply(change, true);
    did(changes);
    choose(false);
    scrollTo(0);
    paint();
  }

  // ---- Pointers ----

  /** A pointer that writes or erases, and where on the screen it was last. */
  interface Held {
    pointer: number;
    pen: boolean;
    began: number;
    screenY: number;
  }
  interface Line extends Held {
    points: Point[];
    /** The last reports as they came, to tell where the pen is going. */
    trail: Report[];
  }
  interface Rub extends Held {
    changes: Change[];
    x: number;
    y: number;
  }
  let line: Line | null = null;
  let rub: Rub | null = null;
  let penSeen = false;
  let lastPen = -Infinity;
  /** Fingers on the sheet that scroll, with where each was last. */
  const fingers = new Map<number, number>();
  let speed = 0;
  let lastMove = 0;
  let glide = 0;
  /** What a finger did, with the time it ended, for as long as it may turn out to have been the hand. */
  let marks: { changes: Change[]; ended: number }[] = [];

  const spot = (event: PointerEvent): { x: number; y: number } => ({
    x: Math.max(0, Math.min(width, (event.clientX - box.left - margin) / scale)),
    y: Math.max(0, (event.clientY - box.top) / scale + scroll),
  });

  const add = (event: PointerEvent) => {
    if (!line) return;
    const { x, y } = spot(event);
    const { trail } = line;
    trail.push({ x, y, pressure: line.pen ? event.pressure : 1, t: event.timeStamp });
    while (event.timeStamp - trail[0].t > MEMORY) trail.shift();
    const last = line.points[line.points.length - 1];
    // Not every pen reports a pressure, and a finger's says nothing about the line it wants.
    const pressed = line.pen && event.pressure > 0 ? event.pressure * 255 : last?.p ?? EVEN;
    const p = Math.round(last ? last.p + (pressed - last.p) * 0.4 : pressed);
    if (last && Math.hypot(x - last.x, y - last.y) < NEAR) return;
    line.points.push(last || chosen === PEN ? { x, y, p } : { x, y, p, pen: chosen });
  };

  /** Ends the line under way and keeps it. */
  function finish() {
    if (rub) {
      const { changes, pen } = rub;
      rub = null;
      if (changes.length) did(changes);
      if (changes.length && !pen) marks.push({ changes, ended: Date.now() });
    }
    if (!line) return;
    const { points, pen } = line;
    line = null;
    wipe();
    const stroke = simplify(points.map((point) => ({ ...point, x: Math.round(point.x * 10) / 10, y: Math.round(point.y * 10) / 10 })));
    const change = { at: strokes.length, stroke, added: true };
    apply(change, true);
    const changes = [change];
    did(changes);
    if (!pen) marks.push({ changes, ended: Date.now() });
    const context = surface(paper, false);
    if (context) paintStroke(context, stroke);
  }
  const takeBack = (changes: Change[]) => {
    for (const change of [...changes].reverse()) apply(change, false);
  };
  /** Ends what is under way as if it had never begun. */
  const drop = () => {
    if (rub) takeBack(rub.changes);
    line = rub = null;
    wipe();
    paint();
  };

  /** The pen is here: what the hand left behind on its way goes, without a trace in the history. */
  const penArrives = () => {
    penSeen = true;
    const since = Date.now() - PALM_MS;
    drop();
    for (const { changes, ended } of marks.reverse()) {
      if (ended < since || past[past.length - 1] !== changes) break;
      past.pop();
      takeBack(changes);
      changed();
    }
    marks = [];
    paint();
  };

  const erase = (event: PointerEvent) => {
    if (!rub) return;
    const { x, y } = spot(event);
    const reach = ERASER / scale;
    const steps = Math.max(1, Math.ceil(Math.hypot(x - rub.x, y - rub.y) / reach));
    const before = rub.changes.length;
    for (let i = 1; i <= steps; i++) {
      const px = rub.x + ((x - rub.x) * i) / steps;
      const py = rub.y + ((y - rub.y) * i) / steps;
      for (let at = strokes.length - 1; at >= 0; at--) {
        if (!hits(strokes[at], px, py, reach)) continue;
        const change = { at, stroke: strokes[at], added: false };
        apply(change, true);
        rub.changes.push(change);
      }
    }
    rub.x = x;
    rub.y = y;
    if (rub.changes.length > before) paint();
  };

  function scrollTo(top: number) {
    // Half a screen of empty lines stays under the last stroke.
    const end = strokes.length ? bounds(strokes).bottom : 0;
    scroll = Math.max(0, Math.min(top, end - box.height / scale / 2));
  }
  const pan = (event: PointerEvent) => {
    const was = fingers.get(event.pointerId)!;
    fingers.set(event.pointerId, event.clientY);
    if (line || rub) return;
    const by = (was - event.clientY) / fingers.size / scale;
    const now = Date.now();
    speed = speed * 0.6 + (by / Math.max(4, now - lastMove)) * 0.4;
    lastMove = now;
    scrollTo(scroll + by);
    paint();
  };
  const coast = () => {
    if (Date.now() - lastMove > 60) speed = 0;
    let at = performance.now();
    const roll = (now: number) => {
      const from = scroll;
      scrollTo(scroll + speed * (now - at));
      speed *= Math.exp(-(now - at) / 325);
      at = now;
      if (scroll !== from) paint();
      if (Math.abs(speed) > 0.02) glide = requestAnimationFrame(roll);
    };
    glide = requestAnimationFrame(roll);
  };

  // Over the buttons too, the pen has a hand beside it that may rest on the page.
  for (const name of ["pointerdown", "pointermove"] as const) {
    tools.addEventListener(name, (event) => {
      if (event.pointerType === "pen") lastPen = Date.now();
    });
  }
  sheet.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    cancelAnimationFrame(glide);
    const isPen = event.pointerType === "pen";
    if (isPen) lastPen = Date.now();
    if (isPen && !penSeen) penArrives();
    if (event.pointerType === "touch" && (line?.pen || Date.now() - lastPen < REST_MS)) return;
    closeRow();
    try {
      sheet.setPointerCapture(event.pointerId);
    } catch {
      // The pointer is gone already. Its events still come here for as long as it is over the sheet.
    }
    const held: Held | null = line ?? rub;
    const rubs = erasing || (isPen && (event.buttons & ERASER_BUTTONS) > 0);
    const x = (event.clientX - box.left - margin) / scale;
    const beside = !rubs && (x < -EDGE || x > width + EDGE);
    const scrolls = event.pointerType === "touch" && (penSeen || fingers.size > 0);
    const full = !held && !rubs && !beside && !scrolls && !opts.room(size);
    if (full) opts.onFull();
    if (event.pointerType === "touch") {
      const both = held && !held.pen && Date.now() - held.began < PINCH_MS;
      if (both) {
        fingers.set(held.pointer, held.screenY);
        drop();
      }
      if (scrolls || both || (!held && (beside || full))) {
        if (!fingers.size || both) speed = 0;
        lastMove = Date.now();
        fingers.set(event.pointerId, event.clientY);
        return;
      }
    }
    if (held || beside || full) return;
    const now: Held = { pointer: event.pointerId, pen: isPen, began: Date.now(), screenY: event.clientY };
    if (rubs) {
      rub = { ...now, changes: [], ...spot(event) };
      erase(event);
      return;
    }
    line = { ...now, points: [], trail: [] };
    add(event);
    paintWet(0);
  });

  sheet.addEventListener("pointermove", (event) => {
    if (event.pointerType === "pen") lastPen = Date.now();
    if (fingers.has(event.pointerId)) return pan(event);
    const held: Held | null = line ?? rub;
    if (held?.pointer !== event.pointerId) return;
    held.screenY = event.clientY;
    if (rub) return erase(event);
    if (!line) return;
    const from = line.points.length;
    // A pen reports faster than the screen draws; the points in between make the line smooth.
    const events = event.getCoalescedEvents?.() ?? [];
    for (const each of events.length ? events : [event]) add(each);
    if (line.points.length > from) paintWet(from);
    paintTip();
  });

  sheet.addEventListener("pointerup", (event) => {
    if (fingers.delete(event.pointerId)) {
      if (!fingers.size) coast();
    } else if (rub?.pointer === event.pointerId || line?.pointer === event.pointerId) {
      finish();
    }
  });
  sheet.addEventListener("pointercancel", (event) => {
    fingers.delete(event.pointerId);
    // Android takes a touch back when it was the palm, or a swipe that belongs to the system.
    const held: Held | null = line ?? rub;
    if (held?.pointer !== event.pointerId) return;
    if (held.pen) finish();
    else drop();
  });
  // Older WebViews scroll or select on a touch that only the pointer events were told to leave alone.
  sheet.addEventListener("touchstart", (event) => event.preventDefault(), { passive: false });
  sheet.addEventListener("wheel", (event) => {
    scrollTo(scroll + event.deltaY / scale);
    paint();
  }, { passive: true });
  sheet.addEventListener("contextmenu", (event) => event.preventDefault());

  // ---- Leaving ----

  function flush() {
    finish();
    if (timer === null) return;
    clearTimeout(timer);
    report();
  }
  function done() {
    finish();
    if (timer !== null) clearTimeout(timer);
    timer = null;
    opts.onDone(drawing());
  }
  function cancel() {
    finish();
    const same = strokes.length === first.length && strokes.every((stroke, i) => stroke === first[i]);
    if (same) opts.onCancel();
    else opts.askDiscard(opts.onCancel);
  }

  const theme = window.matchMedia?.("(prefers-color-scheme: dark)");
  const watcher = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
  watcher?.observe(sheet);
  window.addEventListener("resize", measure);
  theme?.addEventListener("change", measure);

  return {
    el,
    back() {
      if (!closeRow()) done();
    },
    flush,
    destroy() {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      clearTimeout(still);
      cancelAnimationFrame(glide);
      watcher?.disconnect();
      window.removeEventListener("resize", measure);
      theme?.removeEventListener("change", measure);
    },
  };
}
