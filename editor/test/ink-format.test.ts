import { type Drawing, type Stroke, decodeStroke, encodeStroke, foldInk, inkBlock, inkData, parseInk } from "../src/ink/format";

const line: Stroke = [{ x: 10, y: 20.5, p: 128 }, { x: 12.3, y: 19, p: 140 }, { x: 0, y: 400.7, p: 0 }];
const dot: Stroke = [{ x: 383.9, y: 0, p: 255 }];
const drawing: Drawing = { width: 384, strokes: [line, dot] };

test("a stroke comes back to a tenth of a unit, with its pressure", () => {
  expect(decodeStroke(encodeStroke(line))).toEqual(line);
  expect(decodeStroke(encodeStroke(dot))).toEqual(dot);
  expect(decodeStroke(encodeStroke([{ x: 1.04, y: 2.06, p: 3 }]))).toEqual([{ x: 1, y: 2.1, p: 3 }]);
});

test("rounding does not add up along a stroke", () => {
  const steps: Stroke = Array.from({ length: 500 }, (_, i) => ({ x: i * 0.33, y: i * 0.27, p: 128 }));
  const back = decodeStroke(encodeStroke(steps))!;
  expect(Math.abs(back[499].x - steps[499].x)).toBeLessThanOrEqual(0.051);
  expect(Math.abs(back[499].y - steps[499].y)).toBeLessThanOrEqual(0.051);
});

test("a drawing is one line of data in a handwriting block", () => {
  const data = inkData(drawing);
  expect(data).toMatch(/^v1 384 [\w-]+ [\w-]+$/);
  expect(inkBlock(drawing)).toBe("```handwriting\n" + data + "\n```");
  expect(parseInk(data)).toEqual(drawing);
});

test("a stroke can be added or taken out without touching the others", () => {
  const [head, width, first, second] = inkData(drawing).split(" ");
  expect(parseInk([head, width, second].join(" "))).toEqual({ width: 384, strokes: [dot] });
  expect(inkData({ width: 384, strokes: [line] })).toBe([head, width, first].join(" "));
});

test("data this version cannot read is refused as a whole", () => {
  const data = inkData(drawing);
  for (const bad of [
    "", "v1", "v1 384", "v2 384 AAAA", "v1 0 " + encodeStroke(dot), "v1 abc " + encodeStroke(dot), "v1 99999 " + encodeStroke(dot),
    data + " !!!", data + " A", data.slice(0, -1), data + "\nmore", "hello world",
  ]) expect(parseInk(bad), bad).toBeNull();
});

test("a stroke keeps the thickness of its pen, and one of the usual pen says nothing about it", () => {
  const thick: Stroke = [{ ...line[0], pen: 3.8 }, ...line.slice(1)];
  expect(encodeStroke(thick)).toBe("38." + encodeStroke(line));
  expect(decodeStroke(encodeStroke(thick))).toEqual(thick);
  expect(encodeStroke(line)).not.toContain(".");
  expect(parseInk(inkData({ width: 384, strokes: [thick, dot] }))).toEqual({ width: 384, strokes: [thick, dot] });
});

test("a thickness no pen has is damage", () => {
  for (const pen of ["0.", ".", "201.", "-3.", "3.8.", "x.", "038."]) expect(decodeStroke(pen + encodeStroke(dot)), pen).toBeNull();
});

test("a drawing with no strokes left is not a drawing", () => {
  expect(parseInk("v1 384 ")).toBeNull();
});

test("foldInk replaces only the data of handwriting blocks", () => {
  const block = inkBlock(drawing);
  expect(foldInk(`Hi\n\n${block}\n\nthere`, "[Handwriting]")).toBe("Hi\n\n[Handwriting]\n\nthere");
  expect(foldInk(`${block}\n${block}`, "")).toBe("\n");
  const code = "```js\nconst a = 1;\n```";
  expect(foldInk(code, "x")).toBe(code);
  // Handwriting shown as an example inside a longer fence is text.
  const example = "````\n" + block + "\n````";
  expect(foldInk(example, "x")).toBe(example);
  expect(foldInk("```handwriting\nnever closed", "x")).toBe("```handwriting\nnever closed");
});
