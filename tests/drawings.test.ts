import { describe, expect, it } from "vitest";
import { builtinDrawings } from "../src/drawings/builtin";
import { DrawingManager } from "../src/drawings/manager";
import type { DrawingContext, PaneView } from "../src/drawings/types";
import { fieldDefaults, type FieldValue } from "../src/fields";
import { hitShape, textBox, type PathShape, type TextShape } from "../src/paint/shapes";
import { ChartDocument } from "../src/state/document";
import type { Anchor, Timeframe } from "../src/types";
import { DEFAULT_FONT, LIGHT } from "../src/view/theme";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const START = Date.UTC(2025, 0, 6);
const WIDTH = 800;
const HEIGHT = 400;
const theme = { ...LIGHT, font: DEFAULT_FONT };

/** Hour bars, 10px apart, that trade for 7 hours a day. Prices 0 to 200, or 10 to 1000 on a log scale. */
const createView = (scale: "linear" | "log" = "linear", timeframe: Timeframe = "1h"): PaneView => {
  const step = timeframe === "1d" ? DAY : HOUR;
  const perDay = timeframe === "1d" ? 1 : 7;
  const indexOf = (time: number) => {
    const days = Math.floor((time - START) / DAY);
    const intoDay = Math.floor((time - START - days * DAY) / step);
    return days * perDay + Math.min(perDay - 1, intoDay);
  };
  return {
    width: WIDTH,
    height: HEIGHT,
    bars: [],
    timeframe,
    theme,
    locale: "en",
    indexOf,
    x: (time) => indexOf(time) * 10 + 5,
    y: (price) =>
      scale === "log" ? HEIGHT * (1 - (Math.log10(price) - 1) / 2) : HEIGHT - price * 2,
    timeAt: (x) => {
      const index = Math.floor(x / 10);
      const day = Math.floor(index / perDay);
      return START + day * DAY + (index - day * perDay) * step;
    },
    priceAt: (y) => (scale === "log" ? 10 ** (1 + 2 * (1 - y / HEIGHT)) : (HEIGHT - y) / 2),
    formatPrice: (price) => price.toFixed(2),
  };
};

const linear = createView();

/** An anchor on bar `index` of a view. */
const at = (index: number, price: number, view = linear): Anchor => ({
  time: view.timeAt(index * 10 + 5),
  price,
});

const draw = (
  type: string,
  anchors: readonly Anchor[],
  style: Record<string, FieldValue> = {},
  view = linear,
) => {
  const definition = builtinDrawings.find((candidate) => candidate.type === type)!;
  const points = anchors.map(({ time, price }) => ({ x: view.x(time), y: view.y(price) }));
  const context = {
    anchors,
    points,
    style: { ...fieldDefaults(definition.style), ...style },
    view,
  } as DrawingContext;
  const shapes = definition.shapes(context);
  return {
    shapes,
    lines: shapes.filter((shape): shape is PathShape => shape.kind === "path" && !!shape.stroke),
    texts: shapes.filter((shape): shape is TextShape => shape.kind === "text"),
    handles: definition.handles?.(context) ?? points,
    isHit: (x: number, y: number) => shapes.some((shape) => hitShape(shape, { x, y }, 2, theme)),
    drag: (index: number, to: Anchor) =>
      draw(
        type,
        definition.moveHandle?.(anchors, index, to, view) ??
          anchors.map((anchor, i) => (i === index ? to : anchor)),
        style,
        view,
      ),
  };
};

describe("every tool", () => {
  it("keeps the type names that saved charts refer to", () => {
    expect(builtinDrawings.map(({ type }) => type).sort()).toEqual([
      "arrow",
      "channel",
      "extendedLine",
      "fibRetracement",
      "horizontalLine",
      "measure",
      "ray",
      "rectangle",
      "text",
      "trendLine",
      "verticalLine",
    ]);
  });

  it.each(builtinDrawings)(
    "$type can be painted and grabbed while all its points are still under the cursor",
    ({ type, points }) => {
      const drawing = draw(
        type,
        Array.from({ length: points }, () => at(30, 100)),
      );
      const coordinates = [
        ...drawing.handles,
        ...drawing.shapes.flatMap((shape) => (shape.kind === "path" ? shape.points : [])),
        ...drawing.texts.map((shape) => shape.at),
      ].flatMap(({ x, y }) => [x, y]);
      expect(drawing.shapes.length).toBeGreaterThan(0);
      expect(drawing.handles.length).toBeGreaterThan(0);
      expect(coordinates.filter((value) => !Number.isFinite(value))).toEqual([]);
    },
  );

  // A channel has handles that slide along a slanted line; its own tests cover them.
  it.each(builtinDrawings.filter(({ type }) => type !== "channel"))(
    "$type leaves the dragged handle under the cursor",
    ({ type, points }) => {
      const drawing = draw(type, [at(10, 40), at(30, 80), at(16, 120)].slice(0, points));
      const to = at(45, 150);
      drawing.handles.forEach((before, i) => {
        const after = drawing.drag(i, to).handles[i]!;
        const cursor = { x: linear.x(to.time), y: linear.y(to.price) };
        // Handles in the middle of an edge follow the cursor along one axis.
        expect(after.x === cursor.x || Math.abs(after.y - cursor.y) < 1e-6).toBe(true);
        expect(after).not.toEqual(before);
      });
    },
  );
});

describe("points that are not finite", () => {
  it("are refused before they get into the saved state", () => {
    const document = new ChartDocument(
      { drawings: {}, indicators: {} },
      { drawings: "", indicators: "" },
      () => {},
    );
    const drawings = new DrawingManager(document, () => {});
    const type = "horizontalLine";
    const id = drawings.add({ type, points: [{ time: START, price: 1 }] });
    const before = drawings.list;
    for (const point of [
      { time: START, price: NaN },
      { time: Infinity, price: 1 },
    ]) {
      expect(() => drawings.add({ type, points: [point] })).toThrow(/"horizontalLine".*finite/);
      expect(() => drawings.update(id, { points: [point] })).toThrow(/"horizontalLine".*finite/);
    }
    expect(drawings.list).toBe(before);
  });
});

describe("lines", () => {
  const anchors = [at(20, 60), at(30, 80)];

  it("ends a trend line at its points", () => {
    const line = draw("trendLine", anchors);
    expect(line.isHit(linear.x(anchors[0]!.time), linear.y(60))).toBe(true);
    expect(line.isHit(linear.x(at(40, 0).time), linear.y(100))).toBe(false);
  });

  it("runs a ray from the first point through the second to the edge of the pane", () => {
    const ray = draw("ray", anchors);
    const [from, to] = ray.lines[0]!.points;
    expect(from).toEqual({ x: 205, y: 280 });
    expect(to!.x >= WIDTH || to!.y <= 0).toBe(true);
    expect(ray.isHit(305, 240)).toBe(true);
    expect(ray.isHit(405, 200)).toBe(true);
    expect(ray.isHit(105, 320)).toBe(false);
  });

  it("runs a ray to the left, straight up and straight down as well", () => {
    expect(draw("ray", [at(30, 80), at(20, 80)]).lines[0]!.points[1]!.x).toBeLessThanOrEqual(0);
    expect(draw("ray", [at(30, 80), at(30, 90)]).lines[0]!.points[1]!.y).toBeLessThanOrEqual(0);
    const down = draw("ray", [at(30, 90), at(30, 80)]).lines[0]!.points[1]!;
    expect(down.y).toBeGreaterThanOrEqual(HEIGHT);
  });

  it("runs an extended line across the pane in both directions", () => {
    const line = draw("extendedLine", anchors);
    expect(line.isHit(405, 200)).toBe(true);
    expect(line.isHit(105, 320)).toBe(true);
  });

  it("draws a horizontal line across the whole pane with its price inside the right edge", () => {
    const line = draw("horizontalLine", [at(20, 60)]);
    expect(line.isHit(0, 280)).toBe(true);
    expect(line.isHit(WIDTH, 280)).toBe(true);
    const box = textBox(line.texts[0]!, theme);
    expect(line.texts[0]!.text).toBe("60.00");
    expect(box.x).toBeGreaterThan(WIDTH / 2);
    expect(box.x + box.width).toBeLessThanOrEqual(WIDTH);
  });

  it("keeps the price of a horizontal line inside the pane when the line is at the very top", () => {
    const box = textBox(draw("horizontalLine", [at(20, 199)]).texts[0]!, theme);
    expect(box.y).toBeGreaterThanOrEqual(0);
  });

  it("keeps the handle of a horizontal line in view after its point is scrolled away", () => {
    const [handle] = draw("horizontalLine", [at(-500, 60)]).handles;
    expect(handle!.x).toBeGreaterThanOrEqual(0);
    expect(handle!.y).toBe(280);
  });

  it("keeps the handle of a vertical line in view when its price is off the scale", () => {
    const [handle] = draw("verticalLine", [at(20, 9000)]).handles;
    expect(handle!.y).toBeGreaterThanOrEqual(0);
    expect(handle!.x).toBe(205);
  });
});

describe("channel", () => {
  // The third point is on another day than the first two, so times and pixels are not proportional.
  const anchors = [at(4, 40), at(30, 80), at(16, 120)];
  const expectParallelogram = ({ handles }: ReturnType<typeof draw>) => {
    const [a, b, c, d] = handles;
    expect(c!.x).toBe(a!.x);
    expect(d!.x).toBe(b!.x);
    expect(d!.y - c!.y).toBeCloseTo(b!.y - a!.y, 6);
  };

  it("puts the second line through the third point", () => {
    const drawing = draw("channel", anchors);
    expectParallelogram(drawing);
    const parallel = drawing.lines.find(({ points }) => points[0]!.y === drawing.handles[2]!.y)!;
    const through = { x: linear.x(anchors[2]!.time), y: linear.y(120) };
    expect(hitShape(parallel, through, 0.1, theme)).toBe(true);
  });

  it.each([0, 1, 2, 3, 4])("stays a parallelogram when handle %i is dragged", (index) => {
    for (const scale of ["linear", "log"] as const) {
      const view = createView(scale);
      expectParallelogram(draw("channel", anchors, {}, view).drag(index, at(22, 150)));
    }
  });

  it("moves a dragged corner exactly to the cursor", () => {
    const to = at(12, 150);
    for (const index of [0, 1, 2, 3]) {
      const handle = draw("channel", anchors).drag(index, to).handles[index]!;
      expect(handle.x).toBe(linear.x(to.time));
      expect(handle.y).toBeCloseTo(linear.y(150), 6);
    }
  });

  it("keeps its height when an end of the base line is dragged", () => {
    const height = ({ handles }: ReturnType<typeof draw>) => handles[0]!.y - handles[2]!.y;
    const placed = draw("channel", [at(4, 40), at(30, 80), at(4, 100)]);
    expect(height(placed)).toBe(120);
    expect(height(placed.drag(0, at(9, 10)))).toBeCloseTo(120, 6);
    expect(height(placed.drag(1, at(50, 10)))).toBeCloseTo(120, 6);
  });

  it.each(["linear", "log"] as const)(
    "keeps its height across nights without bars, on a %s scale",
    (scale) => {
      const height = ({ handles }: ReturnType<typeof draw>) => handles[2]!.y - handles[0]!.y;
      const placed = draw("channel", anchors, {}, createView(scale));
      for (const index of [0, 1])
        for (const to of [at(9, 30), at(20, 90), at(29, 199), at(50, 11)])
          expect(height(placed.drag(index, to))).toBeCloseTo(height(placed), 6);
    },
  );

  it("stays in reach when its base line gets steep on a log scale", () => {
    const placed = draw("channel", [at(0, 20), at(400, 900), at(10, 30)], {}, createView("log"));
    const { handles } = placed.drag(0, at(399, 11));
    expect(handles.filter(({ x, y }) => !Number.isFinite(x + y))).toEqual([]);
  });

  it("does not jump at the start of a drag, even across a night without bars", () => {
    const drawing = draw("channel", anchors);
    const nudged = drawing.drag(0, { ...anchors[0]!, price: 40.01 });
    drawing.handles.forEach((handle, i) =>
      expect(Math.abs(nudged.handles[i]!.y - handle.y)).toBeLessThan(0.1),
    );
    // Exactly the same points when it is dragged back.
    const { moveHandle } = builtinDrawings.find(({ type }) => type === "channel")!;
    for (const index of [0, 1])
      expect(moveHandle!(anchors, index, anchors[index]!, createView("log"))).toEqual(anchors);
  });

  it("survives a base line dragged until it is vertical", () => {
    const vertical = draw("channel", anchors).drag(0, at(30, 60));
    expect(vertical.handles.every(({ x, y }) => Number.isFinite(x + y))).toBe(true);
    expect(vertical.drag(1, at(40, 90)).handles.every(({ y }) => Number.isFinite(y))).toBe(true);
  });

  it("can hide its middle line", () => {
    const count = (middle: boolean) => draw("channel", anchors, { middle }).lines.length;
    expect(count(true) - count(false)).toBe(1);
  });
});

describe("rectangle", () => {
  const rectangle = draw("rectangle", [at(20, 60), at(40, 100)]);

  it("has a handle on every corner and edge", () => {
    const spots = new Set(rectangle.handles.map(({ x, y }) => `${x} ${y}`));
    expect(spots.size).toBe(8);
  });

  it("keeps the dragged corner in hand when it crosses the opposite corner", () => {
    rectangle.handles.slice(0, 4).forEach((_, i) => {
      const crossed = [at(60, 150), at(5, 10), at(60, 10), at(5, 150)];
      for (const to of crossed) {
        const handle = rectangle.drag(i, to).handles[i];
        expect(handle).toEqual({ x: linear.x(to.time), y: linear.y(to.price) });
      }
    });
  });

  it("moves only one side when an edge is dragged", () => {
    const bounds = (drawing: ReturnType<typeof draw>) => {
      const { points } = drawing.lines[0]!;
      const xs = points.map(({ x }) => x);
      const ys = points.map(({ y }) => y);
      return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    };
    const before = bounds(rectangle);
    for (const index of [4, 5, 6, 7]) {
      const after = bounds(rectangle.drag(index, at(50, 120)));
      expect(after.filter((value, i) => value !== before[i]).length).toBeGreaterThan(0);
      expect(after.filter((value, i) => value !== before[i]).length).toBeLessThanOrEqual(2);
      const horizontal = index % 2 === 0;
      expect(horizontal ? after.slice(0, 2) : after.slice(2)).toEqual(
        horizontal ? before.slice(0, 2) : before.slice(2),
      );
    }
  });

  it("reaches the right edge of the pane when extended", () => {
    const anchors = [at(20, 60), at(40, 100)];
    expect(draw("rectangle", anchors).isHit(WIDTH - 1, 240)).toBe(false);
    expect(draw("rectangle", anchors, { extendRight: true }).isHit(WIDTH - 1, 240)).toBe(true);
  });
});

describe("fib retracement", () => {
  const anchors = [at(30, 100), at(50, 200)];
  const labelsOf = (style = {}, view = linear, points = anchors) =>
    draw("fibRetracement", points, style, view).texts.map(({ text }) => text);

  it("counts from the end of the move back to its start", () => {
    expect(labelsOf()).toEqual([
      "0 (200.00)",
      "0.236 (176.40)",
      "0.382 (161.80)",
      "0.5 (150.00)",
      "0.618 (138.20)",
      "0.786 (121.40)",
      "1 (100.00)",
    ]);
  });

  it("counts the other way when reversed", () => {
    expect(labelsOf({ reverse: true, levels: "0 0.236 1" })).toEqual([
      "0 (100.00)",
      "0.236 (123.60)",
      "1 (200.00)",
    ]);
  });

  it("takes levels as shares of the price, not of the pixels, on a log scale", () => {
    const view = createView("log");
    const fib = draw("fibRetracement", [at(30, 10), at(50, 1000)], { levels: "0.5" }, view);
    expect(fib.texts[0]!.text).toBe("0.5 (505.00)");
    expect(fib.isHit(view.x(at(40, 0).time), view.y(505))).toBe(true);
  });

  it("reads levels in any order and skips what is not a number", () => {
    expect(labelsOf({ levels: "1, , abc 0.5;0, 0.5 Infinity -0.5" })).toEqual([
      "-0.5 (250.00)",
      "0 (200.00)",
      "0.5 (150.00)",
      "1 (100.00)",
    ]);
  });

  it("does not take a trailing or doubled comma for a level", () => {
    expect(labelsOf({ levels: ",0.5,,1," })).toEqual(["0.5 (150.00)", "1 (100.00)"]);
  });

  it("still shows its trend line when no level can be read", () => {
    expect(draw("fibRetracement", anchors, { levels: "none" }).lines).toHaveLength(1);
  });

  it("hides labels that would be painted over each other", () => {
    expect(labelsOf({ levels: "0, 0.01, 0.02, 1" })).toEqual(["0 (200.00)", "1 (100.00)"]);
  });

  it("can hide all labels", () => {
    expect(labelsOf({ labels: false })).toEqual([]);
  });

  it("keeps the labels inside the pane when the lines start at its left edge", () => {
    for (const first of [-40, 0, 3]) {
      const { texts } = draw("fibRetracement", [at(first, 100), at(50, 180)]);
      expect(texts.length).toBe(7);
      expect(texts.every((text) => textBox(text, theme).x >= 0)).toBe(true);
    }
  });

  it("leaves the space between its lines free for panning the chart", () => {
    const fib = draw("fibRetracement", anchors, { levels: "0, 1" });
    expect(fib.isHit(linear.x(at(32, 0).time), linear.y(190))).toBe(false);
    expect(fib.isHit(linear.x(at(32, 0).time), linear.y(200))).toBe(true);
  });
});

describe("text", () => {
  it("shows a placeholder that can be clicked while it is empty", () => {
    const empty = draw("text", [at(20, 100)], { text: "  " });
    expect(empty.texts[0]!.text.trim()).not.toBe("");
    expect(empty.isHit(220, 212)).toBe(true);
  });

  it("does not move when its background is switched on", () => {
    const [plain] = draw("text", [at(20, 100)], { text: "Note" }).texts;
    const [boxed] = draw("text", [at(20, 100)], { text: "Note", box: true }).texts;
    expect(boxed!.background).toBeDefined();
    expect(textBox(boxed!, theme)).toEqual(textBox(plain!, theme));
  });
});

describe("arrow", () => {
  it("points at the second point", () => {
    const [line] = draw("arrow", [at(20, 60), at(30, 80)]).lines;
    expect(line!.arrow).toBe(true);
    expect(line!.points.at(-1)).toEqual({ x: 305, y: 240 });
  });

  it("has a label only when there is text, and keeps it clear of the line", () => {
    expect(draw("arrow", [at(20, 60), at(30, 80)]).texts).toHaveLength(0);
    const tips = [at(50, 100), at(10, 100), at(30, 180), at(30, 20)];
    for (const tip of tips) {
      const { lines, texts } = draw("arrow", [at(30, 100), tip], { text: "Two\nlines" });
      const box = textBox(texts[0]!, theme);
      const corners = [
        { x: box.x, y: box.y },
        { x: box.x + box.width, y: box.y },
        { x: box.x, y: box.y + box.height },
        { x: box.x + box.width, y: box.y + box.height },
        { x: box.x + box.width / 2, y: box.y + box.height / 2 },
      ];
      expect(corners.some((corner) => hitShape(lines[0]!, corner, 0, theme))).toBe(false);
    }
  });
});

describe("measure", () => {
  const label = (from: Anchor, to: Anchor, view = linear) =>
    draw("measure", [from, to], {}, view).texts[0]!;

  it("shows the change, percentage, bars and elapsed time", () => {
    expect(label(at(1, 100), at(3, 112.4)).text).toBe("+12.40 (12.40%) · 2 × 1h · 2h");
    expect(label(at(3, 80), at(2, 60)).text).toBe("-20.00 (-25.00%) · 1 × 1h · 1h");
  });

  it("counts elapsed time through the hours without bars", () => {
    expect(label(at(1, 100), at(10, 100)).text).toBe("0.00 (0.00%) · 9 × 1h · 1d 2h");
  });

  it("counts whole days on daily bars across a clock change", () => {
    const view = createView("linear", "1d");
    const from = at(2, 100, view);
    const later = at(12, 110, view);
    const to = { ...later, time: later.time + HOUR };
    expect(label(from, to, view).text).toBe("+10.00 (10.00%) · 10 × 1d · 10d");
  });

  it("leaves out the percentage when measuring from zero", () => {
    expect(label(at(1, 0), at(3, 5)).text).toBe("+5.00 · 2 × 1h · 2h");
  });

  it("is painted in the up color for a rise and the down color for a fall", () => {
    expect(label(at(1, 100), at(3, 120)).background).toBe("up");
    expect(label(at(3, 100), at(1, 80)).background).toBe("down");
  });

  it("keeps its label inside the pane at every edge", () => {
    const spots: [Anchor, Anchor][] = [
      [at(0, 1), at(1, 199)],
      [at(78, 199), at(79, 1)],
      [at(40, 150), at(45, 199)],
      [at(40, 50), at(45, 1)],
    ];
    for (const [from, to] of spots) {
      const box = textBox(label(from, to), theme);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(WIDTH);
      expect(box.y + box.height).toBeLessThanOrEqual(HEIGHT);
    }
  });

  it("lets its label leave the pane with the box when scrolled away", () => {
    const box = textBox(label(at(-60, 100), at(-50, 120)), theme);
    expect(box.x + box.width).toBeLessThan(0);
  });
});
