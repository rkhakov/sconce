import { describe, expect, it } from "vitest";
import {
  hitShape,
  paintShape,
  type PathShape,
  type Shape,
  type TextShape,
} from "../src/paint/shapes";
import { DEFAULT_FONT, LIGHT, type Theme } from "../src/view/theme";

const theme: Theme = { ...LIGHT, font: DEFAULT_FONT };

/** Stands in for a canvas and keeps what was stroked and filled, in order. */
const record = (shape: Shape) => {
  const painted: { op: string; points: { x: number; y: number }[]; color: string }[] = [];
  const texts: string[] = [];
  const dashes: number[][] = [];
  const dashOffsets: number[] = [];
  let points: { x: number; y: number }[] = [];
  const canvas = {
    globalAlpha: 1,
    fillStyle: "",
    strokeStyle: "",
    lineDashOffset: 0,
    save() {},
    restore() {},
    closePath() {},
    beginPath: () => void (points = []),
    lineTo: (x: number, y: number) => void points.push({ x, y }),
    setLineDash: (dash: number[]) => void dashes.push(dash),
    stroke() {
      painted.push({ op: "stroke", points, color: canvas.strokeStyle });
      dashOffsets.push(canvas.lineDashOffset);
    },
    fill: () => void painted.push({ op: "fill", points, color: canvas.fillStyle }),
    fillText: (text: string) => void texts.push(text),
  };
  paintShape(canvas as unknown as CanvasRenderingContext2D, shape, theme);
  return { painted, texts, dashes, dashOffsets };
};

const line = (rest: Partial<PathShape> = {}): PathShape => ({
  kind: "path",
  points: [
    { x: 10, y: 20.3 },
    { x: 110, y: 20.3 },
  ],
  stroke: "accent",
  ...rest,
});

describe("painting", () => {
  it("covers exactly one row of pixels with a 1px horizontal line", () => {
    const [stroke] = record(line()).painted;
    expect(stroke!.points.map(({ y }) => y - 0.5)).toEqual([20, 20]);
  });

  it("covers exactly one column of pixels with a 1px vertical line", () => {
    const points = [
      { x: 40.8, y: 10 },
      { x: 40.8, y: 90 },
    ];
    const [stroke] = record(line({ points })).painted;
    expect(stroke!.points.map(({ x }) => x - 0.5)).toEqual([40, 40]);
  });

  it("covers exactly two rows of pixels with a 2px horizontal line", () => {
    const [stroke] = record(line({ width: 2 })).painted;
    expect(stroke!.points.map(({ y }) => y - 1)).toEqual([19, 19]);
  });

  it("does not bend a slanted line to the pixel grid", () => {
    const points = [
      { x: 10.2, y: 20.3 },
      { x: 110.7, y: 80.6 },
    ];
    expect(record(line({ points })).painted[0]!.points).toEqual(points);
  });

  it("paints theme token names in the theme's color and other colors as they are", () => {
    expect(record(line({ stroke: "down" })).painted[0]!.color).toBe(LIGHT.down);
    expect(record(line({ stroke: "#abcdef" })).painted[0]!.color).toBe("#abcdef");
  });

  it("makes the dashes of a thick line longer than those of a thin one", () => {
    const dashOf = (width: number) => record(line({ dash: "dashed", width })).dashes[0]![0]!;
    expect(dashOf(4)).toBeGreaterThan(dashOf(1));
  });

  it("ends an arrow's line behind the tip, so a thick line does not poke through the head", () => {
    const { painted } = record(line({ arrow: true, width: 4 }));
    const [stroke, head] = painted;
    expect(head!.op).toBe("fill");
    expect(Math.max(...head!.points.map(({ x }) => x))).toBe(110);
    expect(Math.max(...stroke!.points.map(({ x }) => x))).toBeLessThan(110);
  });

  it("keeps the head of a very short arrow inside the arrow", () => {
    const points = [
      { x: 10, y: 20 },
      { x: 13, y: 20 },
    ];
    const head = record(line({ points, arrow: true, width: 4 })).painted[1]!;
    expect(Math.min(...head.points.map(({ x }) => x))).toBeGreaterThanOrEqual(10);
  });

  it("shows the right part of a line whose ends are millions of pixels off-screen", () => {
    const points = [
      { x: -4e8, y: -2e8 + 100 },
      { x: 4e8, y: 2e8 + 100 },
    ];
    const [a, b] = record(line({ points })).painted[0]!.points;
    for (const { x, y } of [a!, b!]) {
      expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThan(50_000);
      expect(y).toBeCloseTo(100 + x / 2, 3);
    }
    expect(a!.x).toBeLessThan(0);
    expect(b!.x).toBeGreaterThan(4000);
  });

  it("moves the dashes along with a line that starts far off-screen while the chart is panned", () => {
    const patternAtLeftEdge = (start: number) => {
      const points = [
        { x: start, y: 20 },
        { x: 500, y: 20 },
      ];
      const { painted, dashOffsets } = record(line({ points, dash: "dashed" }));
      return dashOffsets[0]! - painted[0]!.points[0]!.x;
    };
    expect(patternAtLeftEdge(-30_003) - patternAtLeftEdge(-30_000)).toBeCloseTo(3, 6);
  });

  it("still fills the screen inside a rectangle whose corners are millions of pixels away", () => {
    const far = 3e8;
    const points = [
      { x: 50, y: -far },
      { x: far, y: -far },
      { x: far, y: far },
      { x: 50, y: far },
    ];
    const [fill] = record({ kind: "path", points, closed: true, fill: "up" }).painted;
    const visible: PathShape = { kind: "path", points: fill!.points, closed: true, fill: "up" };
    expect(fill!.points.every(({ x, y }) => Math.abs(x) < 50_000 && Math.abs(y) < 50_000)).toBe(
      true,
    );
    expect(hitShape(visible, { x: 3000, y: 2000 }, 0, theme)).toBe(true);
    expect(hitShape(visible, { x: 40, y: 2000 }, 0, theme)).toBe(false);
  });

  it("paints nothing for a price that has no place on a log scale", () => {
    const points = [
      { x: 10, y: 20 },
      { x: 110, y: NaN },
    ];
    expect(record(line({ points, fill: "up" })).painted).toEqual([]);
  });

  it("paints each line of a text separately", () => {
    const text: TextShape = { kind: "text", text: "one\ntwo", at: { x: 0, y: 0 }, color: "text" };
    expect(record(text).texts).toEqual(["one", "two"]);
  });
});

describe("clicking", () => {
  const square = [
    { x: 100, y: 100 },
    { x: 200, y: 100 },
    { x: 200, y: 200 },
    { x: 100, y: 200 },
  ];
  const outline: PathShape = { kind: "path", points: square, closed: true, stroke: "accent" };

  it("hits a line within the tolerance and misses it beyond", () => {
    expect(hitShape(line(), { x: 60, y: 25 }, 5, theme)).toBe(true);
    expect(hitShape(line(), { x: 60, y: 27 }, 5, theme)).toBe(false);
  });

  it("does not hit the continuation of a line past its end", () => {
    expect(hitShape(line(), { x: 130, y: 20 }, 5, theme)).toBe(false);
  });

  it("gives a thick line a wider target", () => {
    expect(hitShape(line({ width: 8 }), { x: 60, y: 28 }, 5, theme)).toBe(true);
  });

  it("hits the closing edge of a closed shape but not of an open one", () => {
    const onLeftEdge = { x: 100, y: 150 };
    expect(hitShape(outline, onLeftEdge, 3, theme)).toBe(true);
    expect(hitShape({ ...outline, closed: false }, onLeftEdge, 3, theme)).toBe(false);
  });

  it("hits the inside of a shape only when it is visibly filled", () => {
    const inside = { x: 150, y: 150 };
    expect(hitShape(outline, inside, 3, theme)).toBe(false);
    expect(hitShape({ ...outline, fill: "up" }, inside, 3, theme)).toBe(true);
    expect(hitShape({ ...outline, fill: "up", fillOpacity: 0 }, inside, 3, theme)).toBe(false);
  });

  it("hits a hollow circle on its ring and a filled one anywhere", () => {
    const ring: Shape = { kind: "circle", center: { x: 0, y: 0 }, radius: 40, stroke: "accent" };
    expect(hitShape(ring, { x: 41, y: 0 }, 3, theme)).toBe(true);
    expect(hitShape(ring, { x: 5, y: 5 }, 3, theme)).toBe(false);
    expect(hitShape({ ...ring, fill: "up" }, { x: 5, y: 5 }, 3, theme)).toBe(true);
  });

  it("hits every line of a text, on the side it is aligned to", () => {
    const text: TextShape = {
      kind: "text",
      text: "first line\nsecond line",
      at: { x: 300, y: 100 },
      color: "text",
      size: 20,
      align: "right",
    };
    expect(hitShape(text, { x: 250, y: 140 }, 0, theme)).toBe(true);
    expect(hitShape(text, { x: 310, y: 140 }, 0, theme)).toBe(false);
    expect(hitShape(text, { x: 250, y: 160 }, 0, theme)).toBe(false);
  });

  it("never hits an inert shape", () => {
    expect(hitShape(line({ inert: true }), { x: 60, y: 20 }, 5, theme)).toBe(false);
  });
});
