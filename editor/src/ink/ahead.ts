/** What the pen reported, and when: a place on the page, a pressure from 0 to 1, and a time in ms. */
export interface Report {
  x: number;
  y: number;
  pressure: number;
  t: number;
}

/** The speed now is taken from this many ms, and compared with that of as many ms before. */
const SPAN = 12;
/** Fewer reports than this say nothing about a speed. A finger, or an older phone, needs more than SPAN to send them. */
const ENOUGH = 3;
/** The pressure is compared with the strongest of this many ms. */
const LIFT = 40;
/** How far back reports are of any use. */
export const MEMORY = 2 * LIFT;

interface Speed {
  x: number;
  y: number;
}

/** The straight line that fits the reports best, as a speed. Null when there are too few of them to tell. */
function speed(trail: Report[], from: number, to: number): Speed | null {
  const count = to - from + 1;
  if (count < ENOUGH) return null;
  let t = 0, x = 0, y = 0;
  for (let i = from; i <= to; i++) {
    t += trail[i].t / count;
    x += trail[i].x / count;
    y += trail[i].y / count;
  }
  let tt = 0, tx = 0, ty = 0;
  for (let i = from; i <= to; i++) {
    const dt = trail[i].t - t;
    tt += dt * dt;
    tx += dt * (trail[i].x - x);
    ty += dt * (trail[i].y - y);
  }
  return tt > 0.01 ? { x: tx / tt, y: ty / tt } : null;
}

/**
 * Where the pen will be in `ms`. What is drawn reaches the eye 20 to 30 ms after the pen was there, and this closes most
 * of that gap. A wrong guess shows as a twitch, so it falls short where the pen turns, slows down or is being lifted.
 * WebView has a guess of its own (getPredictedEvents); on real writing it was twice as far off, and ran past the end
 * of a stroke by up to 2 mm.
 */
export function ahead(trail: Report[], ms: number): { x: number; y: number } {
  const end = trail.length - 1;
  const last = trail[end];
  /** The first report of the SPAN that ends with report `to`. */
  const since = (to: number) => {
    let from = to;
    while (from > 0 && (trail[to].t - trail[from - 1].t <= SPAN || (to - from + 1 < ENOUGH && trail[to].t - trail[from - 1].t <= LIFT))) from--;
    return from;
  };
  const start = since(end);
  const now = speed(trail, start, end);
  if (!now) return { x: last.x, y: last.y };

  let trust = 0.5;
  const before = speed(trail, since(start), start);
  if (before) {
    const [a, b] = [Math.hypot(now.x, now.y), Math.hypot(before.x, before.y)];
    const turn = a * b > 0 ? Math.max(0, (now.x * before.x + now.y * before.y) / (a * b)) : 1;
    trust = turn * (a < b ? (a / b) ** 2 : 1);
  }
  let strongest = 0;
  for (let i = end; i >= 0 && last.t - trail[i].t <= LIFT; i--) strongest = Math.max(strongest, trail[i].pressure);
  if (strongest > 0) trust *= (last.pressure / strongest) ** 2;
  return { x: last.x + now.x * ms * trust, y: last.y + now.y * ms * trust };
}
