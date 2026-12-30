import { describe, expect, test } from "vitest";
import { builtinChartTypes } from "../src/chart-types/builtin";
import type { SeriesView } from "../src/chart-types/types";
import { fieldDefaults, type FieldValue } from "../src/fields";
import type { Bar } from "../src/types";
import { DEFAULT_FONT, LIGHT } from "../src/view/theme";

const chartType = (type: string) =>
  builtinChartTypes.find((definition) => definition.type === type)!;

const bar = (open: number, high: number, low: number, close: number): Bar => ({
  time: 0,
  open,
  high,
  low,
  close,
  volume: 0,
});

/** Left, top, right and bottom. Right before left, or bottom before top, turns the other way. */
type Rect = [number, number, number, number];

interface Gradient {
  stops: [number, string][];
  addColorStop(offset: number, color: string): void;
}

/**
 * Stands in for a 2D canvas. Filled rectangles become device pixels, following the non-zero winding
 * rule, and an edge between two pixels is an error because it would look blurred. Lines are kept as
 * points in device pixels.
 */
class FakeCanvas {
  fillStyle: unknown;
  strokeStyle: unknown;
  private readonly layers: { rects: Rect[]; style: unknown }[] = [];
  readonly strokes: { points: [number, number][]; style: unknown }[] = [];
  readonly fills: { points: [number, number][]; style: unknown }[] = [];
  private scales: number[] = [];
  private rects: Rect[] = [];
  private points: [number, number][] = [];

  constructor(private ratio: number) {}
  save() {
    this.scales.push(this.ratio);
  }
  restore() {
    this.ratio = this.scales.pop()!;
  }
  scale(x: number) {
    this.ratio *= x;
  }
  beginPath() {
    this.rects = [];
    this.points = [];
  }
  rect(x: number, y: number, width: number, height: number) {
    const edges = [x, y, x + width, y + height].map((edge) => {
      const device = edge * this.ratio;
      if (Math.abs(device - Math.round(device)) > 1e-6) throw new Error(`blurred edge: ${device}`);
      return Math.round(device);
    });
    this.rects.push(edges as Rect);
  }
  moveTo(x: number, y: number) {
    this.lineTo(x, y);
  }
  lineTo(x: number, y: number) {
    this.points.push([x * this.ratio, y * this.ratio]);
  }
  stroke() {
    this.strokes.push({ points: [...this.points], style: this.strokeStyle });
  }
  fill() {
    if (this.points.length) this.fills.push({ points: [...this.points], style: this.fillStyle });
    this.layers.push({ rects: this.rects, style: this.fillStyle });
  }
  createLinearGradient(): Gradient {
    const stops: [number, string][] = [];
    return {
      stops,
      addColorStop(offset, color) {
        // Canvas throws here too, which would take the whole chart down.
        if (!(offset >= 0 && offset <= 1)) throw new RangeError(`gradient offset ${offset}`);
        stops.push([offset, color]);
      },
    };
  }

  /** Color of every pixel in the row, undefined where nothing is painted. */
  row(y: number): unknown[] {
    const colors = Array<unknown>(WIDTH * this.ratio).fill(undefined);
    for (const { rects, style } of this.layers) {
      const crossing = rects.filter(
        ([, y1, , y2]) => y >= Math.min(y1, y2) && y < Math.max(y1, y2),
      );
      const turns = colors.map(() => 0);
      for (const [x1, y1, x2, y2] of crossing) {
        const turn = Math.sign(x2 - x1) * Math.sign(y2 - y1);
        const end = Math.min(turns.length, Math.max(x1, x2));
        for (let x = Math.max(0, Math.min(x1, x2)); x < end; x++) turns[x]! += turn;
      }
      turns.forEach((count, x) => count !== 0 && (colors[x] = style));
    }
    return colors;
  }
  /** The row of pixels just below a price. */
  rowAt(price: number) {
    return this.row(Math.floor((HEIGHT - price) * this.ratio));
  }
  color(x: number, price: number) {
    return this.rowAt(price)[x * this.ratio];
  }
  /** Painted stretches of that row as `[start, end]`, end exclusive. */
  runsAt(price: number): [number, number][] {
    const runs: [number, number][] = [];
    this.rowAt(price).forEach((color, x) => {
      const last = runs.at(-1);
      if (color === undefined) return;
      if (last && last[1] === x) last[1]++;
      else runs.push([x, x + 1]);
    });
    return runs;
  }
  picture(): unknown[][] {
    return Array.from({ length: HEIGHT * this.ratio }, (_, y) => this.row(y));
  }
}

interface Options {
  bars: readonly Bar[];
  barSpacing: number;
  /** Position of bar 0. */
  start?: number;
  pixelRatio?: number;
  options?: Record<string, FieldValue>;
  from?: number;
  to?: number;
  y?: (price: number) => number;
}

const WIDTH = 200;
const HEIGHT = 100;

/** Paints on a 200 by 100 pane where price 0 is the bottom edge and 100 the top. */
const paint = (type: string, input: Options) => {
  const definition = chartType(type);
  const { bars, barSpacing, start = 0, pixelRatio = 1, y = (price) => HEIGHT - price } = input;
  const canvas = new FakeCanvas(pixelRatio);
  definition.paint({
    canvas: canvas as unknown as CanvasRenderingContext2D,
    bars,
    from: input.from ?? 0,
    to: input.to ?? bars.length - 1,
    barSpacing,
    width: WIDTH,
    height: HEIGHT,
    pixelRatio,
    theme: { ...LIGHT, font: DEFAULT_FONT },
    options: { ...fieldDefaults(definition.options), ...input.options },
    x: (index: number) => start + index * barSpacing,
    y,
  } as SeriesView);
  return canvas;
};

const ohlcTypes = ["candles", "hollowCandles", "bars", "heikinAshi"];
const lineTypes = ["line", "area", "baseline"];
const falling = Array.from({ length: 12 }, () => bar(70, 90, 10, 30));
const offsets = [20, 20.2, 20.5, 20.75, 20.99];
const ratios = [1, 1.25, 1.5, 2, 3];

test("a chart with no visible bars paints nothing", () => {
  for (const { type } of builtinChartTypes) {
    for (const bars of [falling, []]) {
      const canvas = paint(type, { bars, barSpacing: 6, from: 3, to: 2 });
      expect(canvas.picture().flat().filter(Boolean)).toEqual([]);
      expect([canvas.strokes, canvas.fills]).toEqual([[], []]);
    }
  }
});

describe("candles", () => {
  test("neighbors never touch from a spacing of 3 pixels up, wherever the chart is panned", () => {
    for (const type of ["candles", "hollowCandles", "heikinAshi"]) {
      for (const pixelRatio of ratios) {
        for (const barSpacing of [3, 3.3, 4, 4.7, 6, 7.5, 12.1]) {
          for (const start of offsets) {
            const canvas = paint(type, { bars: falling, barSpacing, start, pixelRatio });
            expect(canvas.runsAt(50)).toHaveLength(falling.length);
          }
        }
      }
    }
  });

  test("every body keeps the same width while the chart is panned by part of a pixel", () => {
    for (const pixelRatio of ratios) {
      for (const barSpacing of [4.4, 6, 7.5, 12.1]) {
        const widths = offsets.flatMap((start) =>
          paint("candles", { bars: falling, barSpacing, start, pixelRatio })
            .runsAt(50)
            .map(([left, right]) => right - left),
        );
        expect(new Set(widths).size).toBe(1);
      }
    }
  });

  test("bodies get wider, never narrower, as the chart is zoomed in", () => {
    for (const pixelRatio of ratios) {
      let previous = 0;
      for (let barSpacing = 1; barSpacing < 40; barSpacing += 0.1) {
        const canvas = paint("candles", {
          bars: falling.slice(0, 1),
          barSpacing,
          start: 100,
          pixelRatio,
        });
        const [[left, right]] = canvas.runsAt(50) as [[number, number]];
        expect(right - left).toBeGreaterThanOrEqual(previous);
        previous = right - left;
      }
      expect(previous).toBeGreaterThan(25 * pixelRatio);
    }
  });

  test("the wick is exactly in the middle of the body", () => {
    for (const pixelRatio of ratios) {
      for (const barSpacing of [4, 5.5, 6, 8, 12, 40]) {
        const canvas = paint("candles", {
          bars: falling.slice(0, 3),
          barSpacing,
          start: 40.3,
          pixelRatio,
        });
        const bodies = canvas.runsAt(50);
        const wicks = canvas.runsAt(79);
        expect(wicks).toHaveLength(3);
        bodies.forEach(([left, right], i) => {
          const [wickLeft, wickRight] = wicks[i]!;
          expect(wickLeft - left).toBe(right - wickRight);
          expect(right - left).toBeGreaterThan(wickRight - wickLeft);
        });
      }
    }
  });

  test("a bar that opens and closes at the same price shows a line across the wick", () => {
    for (const type of ["candles", "hollowCandles"]) {
      const canvas = paint(type, { bars: [bar(50, 80, 20, 50)], barSpacing: 12, start: 30 });
      const [[left, right]] = canvas.runsAt(50) as [[number, number]];
      expect(right - left).toBeGreaterThan(5);
      const [[wickLeft, wickRight]] = canvas.runsAt(49) as [[number, number]];
      expect(wickRight - wickLeft).toBe(1);
    }
  });

  test("a bar that never traded away from its open is still visible", () => {
    for (const type of ohlcTypes) {
      for (const barSpacing of [2, 12]) {
        const canvas = paint(type, { bars: [bar(50, 50, 50, 50)], barSpacing, start: 30 });
        expect(canvas.runsAt(50)).toHaveLength(1);
      }
    }
  });

  test("rising bars use the theme's up color and falling bars its down color", () => {
    const bars = [bar(30, 90, 10, 70), bar(70, 90, 10, 30)];
    const canvas = paint("candles", { bars, barSpacing: 20, start: 20 });
    expect(canvas.color(20, 50)).toBe(LIGHT.up);
    expect(canvas.color(40, 50)).toBe(LIGHT.down);
  });

  test("a color chosen in the settings replaces the theme's", () => {
    const options = { up: "purple", down: "series2" };
    const bars = [bar(30, 90, 10, 70), bar(70, 90, 10, 30)];
    const canvas = paint("candles", { bars, barSpacing: 20, start: 20, options });
    expect(canvas.color(20, 50)).toBe("purple");
    expect(canvas.color(40, 50)).toBe(LIGHT.series2);
  });
});

describe("hollow candles", () => {
  test("the body is see-through when the bar closed above its open and solid when below", () => {
    const bars = [bar(30, 90, 10, 70), bar(70, 90, 10, 30)];
    const canvas = paint("hollowCandles", { bars, barSpacing: 20, start: 20, pixelRatio: 2 });
    expect(canvas.color(20, 50)).toBeUndefined();
    expect(canvas.color(40, 50)).toBe(LIGHT.down);
    // Two sides of the outline on the left, one body on the right.
    expect(canvas.runsAt(50)).toHaveLength(3);
    // Both wicks above and below the bodies.
    expect(canvas.runsAt(80)).toHaveLength(2);
    expect(canvas.runsAt(20)).toHaveLength(2);
  });

  test("the color compares the close with the previous close, not with the open", () => {
    const bars = [bar(80, 90, 60, 70), bar(40, 55, 35, 50), bar(65, 70, 55, 60)];
    const canvas = paint("hollowCandles", { bars, barSpacing: 20, start: 20 });
    // Closed above its open but under the bar before: hollow and red.
    expect(canvas.color(40, 45)).toBeUndefined();
    expect(canvas.color(40, 53)).toBe(LIGHT.down);
    // Closed under its open but above the bar before: solid and green.
    expect(canvas.color(60, 62)).toBe(LIGHT.up);
  });
});

describe("OHLC bars", () => {
  test("the open points left and the close points right", () => {
    const canvas = paint("bars", { bars: [bar(30, 90, 10, 70)], barSpacing: 20, start: 50 });
    const [[stemLeft, stemRight]] = canvas.runsAt(50) as [[number, number]];
    const [[openLeft, openRight]] = canvas.runsAt(30) as [[number, number]];
    const [[closeLeft, closeRight]] = canvas.runsAt(70) as [[number, number]];
    expect(openLeft).toBeLessThan(stemLeft);
    expect(openRight).toBe(stemRight);
    expect(closeLeft).toBe(stemLeft);
    expect(closeRight).toBeGreaterThan(stemRight);
  });

  test("a tick at the high or the low does not stick out past the stem", () => {
    for (const pixelRatio of ratios) {
      const canvas = paint("bars", {
        bars: [bar(80.3, 80.3, 20.6, 20.6)],
        barSpacing: 20,
        start: 50,
        pixelRatio,
      });
      const stem = Math.floor(50 * pixelRatio);
      for (const row of canvas.picture()) {
        expect(row[stem] !== undefined).toBe(row.some((color) => color !== undefined));
      }
    }
  });
});

describe("zoomed out until many bars share a pixel", () => {
  // Quiet bars with one spike up and one down.
  const quiet = Array.from({ length: 2000 }, (_, i) =>
    i === 777 ? bar(50, 95, 50, 50) : i === 1234 ? bar(50, 50, 5, 50) : bar(50, 52, 48, 50),
  );

  test("a single bar's extreme is still visible", () => {
    for (const type of ["candles", "hollowCandles", "bars"]) {
      for (const pixelRatio of ratios) {
        const canvas = paint(type, { bars: quiet, barSpacing: 0.1, pixelRatio });
        expect(canvas.runsAt(94)).toHaveLength(1);
        expect(canvas.runsAt(96)).toHaveLength(0);
        expect(canvas.runsAt(6)).toHaveLength(1);
        expect(canvas.runsAt(4)).toHaveLength(0);
      }
    }
  });

  test("a pixel is green when its first bar opened below where its last bar closed", () => {
    // Ten bars per pixel. Each bar falls, but every group of ten gaps up overall.
    const bars = Array.from({ length: 100 }, (_, i) => {
      const base = 20 + (i % 10) * 5;
      return bar(base + 2, base + 3, base - 1, base);
    });
    const canvas = paint("candles", { bars, barSpacing: 0.1 });
    expect(new Set(canvas.picture().flat())).toEqual(new Set([undefined, LIGHT.up]));
  });

  test("panning by part of a pixel moves the picture without changing it", () => {
    const wavy = Array.from({ length: 400 }, (_, i) => {
      const middle = 50 + 30 * Math.sin(i / 40) + 8 * Math.sin(i * 1.7);
      return bar(middle, middle + 5, middle - 5, middle + 3 * Math.cos(i));
    });
    /** The picture cropped to its first painted column, so only its position is lost. */
    const candles = (barSpacing: number, start: number) => {
      const rows = paint("candles", { bars: wavy, barSpacing, start }).picture();
      const left = rows[0]!.findIndex((_, x) => rows.some((row) => row[x] !== undefined));
      return rows.map((row) => row.slice(left, left + 170));
    };
    const line = (barSpacing: number, start: number) => {
      const { points } = paint("line", { bars: wavy, barSpacing, start }).strokes[0]!;
      return points.map(([x, y]) => [x - points[0]![0], y]);
    };
    for (const picture of [candles, line]) {
      for (const barSpacing of [0.05, 0.13, 0.4]) {
        const still = picture(barSpacing, 20);
        for (const start of offsets) expect(picture(barSpacing, start)).toEqual(still);
      }
    }
  });

  test("a line still reaches the highest and the lowest close", () => {
    const closes = quiet.map((b, i) => ({ ...b, close: i === 777 ? 95 : i === 1234 ? 5 : 50 }));
    for (const type of lineTypes) {
      const { points } = paint(type, { bars: closes, barSpacing: 0.1 }).strokes[0]!;
      const ys = points.map(([, y]) => y);
      expect([Math.min(...ys), Math.max(...ys)]).toEqual([5, 95]);
    }
  });

  test("50,000 bars are drawn with a few points per pixel, not one per bar", () => {
    const many = Array.from({ length: 50_000 }, (_, i) => {
      const close = 50 + 40 * Math.sin(i * 1.3);
      return bar(close, close, close, close);
    });
    for (const type of lineTypes) {
      const { points } = paint(type, { bars: many, barSpacing: WIDTH / many.length }).strokes[0]!;
      expect(points.length).toBeLessThanOrEqual(4 * (WIDTH + 1));
    }
  });
});

describe("line, area and baseline", () => {
  const closes = [20, 80, 40, 60, 30].map((close) => bar(close, close, close, close));

  test("the line runs to the pane edges when the next bar is just outside", () => {
    // Bars at -10, 50, 110, 170 and 230: the first and last are outside the 200 wide pane.
    for (const type of lineTypes) {
      const { points } = paint(type, { bars: closes, barSpacing: 60, start: -10, from: 1, to: 3 })
        .strokes[0]!;
      const xs = points.map(([x]) => x);
      expect(Math.min(...xs)).toBeLessThanOrEqual(0);
      expect(Math.max(...xs)).toBeGreaterThanOrEqual(WIDTH);
    }
  });

  test("a lone bar is long enough for canvas to draw it as a dot", () => {
    for (const type of lineTypes) {
      const { points } = paint(type, { bars: closes.slice(0, 1), barSpacing: 6, start: 50 })
        .strokes[0]!;
      const xs = points.map(([x]) => x);
      expect(Math.max(...xs)).toBeGreaterThan(Math.min(...xs));
    }
  });

  test("the area is filled down to the bottom of the pane", () => {
    for (const pixelRatio of [1, 2]) {
      const { points } = paint("area", { bars: closes, barSpacing: 20, pixelRatio }).fills[0]!;
      expect(Math.max(...points.map(([, y]) => y))).toBe(HEIGHT * pixelRatio);
    }
  });

  /** Where the up color gives way to the down color, as a fraction of the height from the top. */
  const colorSplit = (options: Record<string, FieldValue>, y?: (price: number) => number) => {
    const canvas = paint("baseline", { bars: closes, barSpacing: 20, options, y });
    const { stops } = canvas.strokes[0]!.style as Gradient;
    expect(stops.map(([, color]) => color)).toEqual([LIGHT.up, LIGHT.down]);
    expect(stops[0]![0]).toBe(stops[1]![0]);
    const base = canvas.fills[0]!.points.at(-1)![1];
    expect(base / HEIGHT).toBeCloseTo(stops[0]![0]);
    return stops[0]![0];
  };

  test("the base level is a percentage of the pane height counted from the bottom", () => {
    expect(colorSplit({})).toBe(0.5);
    expect(colorSplit({ level: 25 })).toBe(0.75);
    expect(colorSplit({ level: 100 })).toBe(0);
  });

  test("the base level can sit on the bottom edge of a pane that ends between two pixels", () => {
    // 100 px at a ratio of 1.256 is 125.6 device pixels.
    const options = { level: 0 };
    const canvas = paint("baseline", { bars: closes, barSpacing: 20, pixelRatio: 1.256, options });
    expect((canvas.strokes[0]!.style as Gradient).stops[0]![0]).toBeCloseTo(1);
  });

  test("a fixed base price replaces the level", () => {
    expect(colorSplit({ level: 25, fixed: true, price: 90 })).toBeCloseTo(0.1);
  });

  test("a fixed base price out of view leaves the whole pane in one color", () => {
    expect(colorSplit({ fixed: true, price: 5000 })).toBe(0);
    expect(colorSplit({ fixed: true, price: -5000 })).toBe(1);
  });

  test("a base price that a log scale cannot show counts as below everything", () => {
    const log = (price: number) => HEIGHT - 20 * Math.log(price);
    expect(colorSplit({ fixed: true, price: -1 }, log)).toBe(1);
    expect(colorSplit({ fixed: true, price: 0 }, log)).toBe(1);
  });
});

describe("Heikin Ashi", () => {
  const transform = chartType("heikinAshi").transform!;
  const source = [
    bar(10, 12, 9, 11),
    bar(11, 15, 11, 14),
    bar(14, 14, 8, 9),
    bar(9, 10, 8.5, 9.5),
  ].map((b, i) => ({
    ...b,
    time: i * 60_000,
    volume: i + 1,
  }));

  test("each bar opens halfway through the previous one and closes at its own average", () => {
    expect(transform(source)).toEqual([
      { time: 0, open: 10.5, high: 12, low: 9, close: 10.5, volume: 1 },
      { time: 60_000, open: 10.5, high: 15, low: 10.5, close: 12.75, volume: 2 },
      { time: 120_000, open: 11.625, high: 14, low: 8, close: 11.25, volume: 3 },
      // It traded below its averaged open, which then becomes the high.
      { time: 180_000, open: 11.4375, high: 11.4375, low: 8.5, close: 9.25, volume: 4 },
    ]);
  });

  test("no bars in, no bars out", () => {
    expect(transform([])).toEqual([]);
  });
});
