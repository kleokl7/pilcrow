import { type Drawing, penOf } from "./format";
import { bounds, runs, strokeWidth } from "./shape";

/** Empty space kept above and below the ink when a drawing is shown in a note, in units of its page. */
const MARGIN = 10;
const SVG = "http://www.w3.org/2000/svg";

/** The part of the page that a note shows: all of its width, and from the highest stroke to the lowest. */
export function inkView(drawing: Drawing): { top: number; height: number } {
  const { top, bottom } = bounds(drawing.strokes);
  return { top: Math.round(top - MARGIN), height: Math.ceil(bottom - top + 2 * MARGIN) };
}

/** The drawing in the colour of the text around it: one path for each thickness of line. */
export function inkSvg(drawing: Drawing): SVGSVGElement {
  const { top, height } = inkView(drawing);
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", `0 ${top} ${drawing.width} ${height}`);
  svg.setAttribute("aria-hidden", "true");
  svg.style.maxWidth = drawing.width + "px";
  const paths = new Map<number, string>();
  for (const stroke of drawing.strokes) {
    for (const { level, d } of runs(stroke)) {
      const width = strokeWidth(level, penOf(stroke));
      paths.set(width, (paths.get(width) ?? "") + d);
    }
  }
  for (const [width, d] of paths) {
    const path = svg.appendChild(document.createElementNS(SVG, "path"));
    path.setAttribute("stroke-width", String(width));
    path.setAttribute("d", d);
  }
  return svg;
}
