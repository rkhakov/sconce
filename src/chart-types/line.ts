import type { Fields } from "../fields";
import { fade, resolveColor } from "../view/theme";
import { defineChartType } from "./define";
import { columnLocator, inDevicePixels, type Surface } from "./device";
import type { SeriesView } from "./types";

const lineWidth = { kind: "number", label: "Width", default: 2, min: 1, max: 8, step: 1 } as const;
const lineOptions = {
  color: { kind: "color", label: "Color", default: "series1" },
  width: lineWidth,
} as const satisfies Fields;

/**
 * Starts a path through the closes. It reaches one bar past each end of the visible range, because
 * the segment that leads there crosses the edge of the pane.
 */
const traceCloses = (view: Surface): { left: number; right: number } => {
  const { canvas, bars, pixelRatio } = view;
  const from = Math.max(0, view.from - 1);
  const to = Math.min(bars.length - 1, view.to + 1);
  const row = (price: number) => view.y(price) * pixelRatio;
  canvas.beginPath();
  if (view.barSpacing * pixelRatio >= 1) {
    const left = view.x(from) * pixelRatio;
    // Without this sliver a lone bar would have no length, and canvas skips it instead of a dot.
    canvas.moveTo(left - 0.01, row(bars[from]!.close));
    for (let i = from; i <= to; i++) canvas.lineTo(view.x(i) * pixelRatio, row(bars[i]!.close));
    return { left, right: view.x(to) * pixelRatio };
  }
  // Several bars per pixel column: enter at the first close, cover the extremes, leave at the last.
  const columnOf = columnLocator(view);
  let next: number;
  for (let first = from; first <= to; first = next) {
    const column = columnOf(first);
    const entry = bars[first]!.close;
    let [min, max, exit] = [entry, entry, entry];
    for (next = first + 1; next <= to && columnOf(next) === column; next++) {
      exit = bars[next]!.close;
      if (exit < min) min = exit;
      if (exit > max) max = exit;
    }
    const x = column + 0.5;
    canvas.lineTo(x, row(entry));
    if (min < max) {
      canvas.lineTo(x, row(min));
      canvas.lineTo(x, row(max));
      canvas.lineTo(x, row(exit));
    }
  }
  return { left: columnOf(from) + 0.5, right: columnOf(to) + 0.5 };
};

/**
 * Strokes the closes and, with a fill, shades between them and `base`. The fill goes on top of the
 * line, which has the same color, so the path is traced only once.
 */
const paintCloses = (
  view: Surface,
  width: number,
  stroke: string | CanvasGradient,
  fill?: { style: CanvasGradient; base: number },
) => {
  const { canvas } = view;
  const { left, right } = traceCloses(view);
  canvas.lineCap = "round";
  canvas.lineJoin = "round";
  canvas.lineWidth = width * view.pixelRatio;
  canvas.strokeStyle = stroke;
  canvas.stroke();
  if (!fill) return;
  canvas.lineTo(right, fill.base);
  canvas.lineTo(left, fill.base);
  canvas.fillStyle = fill.style;
  canvas.fill();
};

/** The pane height in device pixels, rounded up so that no rounded row lies past it. */
const bottomRow = (view: Surface) => Math.ceil(view.height * view.pixelRatio);

/** A top-to-bottom gradient over the pane. Stops are `[device pixel row, color]`. */
const verticalGradient = (view: Surface, stops: readonly (readonly [number, string])[]) => {
  const bottom = bottomRow(view);
  const gradient = view.canvas.createLinearGradient(0, 0, 0, bottom);
  for (const [row, color] of stops) gradient.addColorStop(row / bottom, color);
  return gradient;
};

export const line = defineChartType({
  type: "line",
  name: "Line",
  icon: '<path d="m3 17 6-7 5 4 7-9"/>',
  options: lineOptions,
  extent: "close",
  paint(view) {
    if (view.from > view.to) return;
    inDevicePixels(view, () =>
      paintCloses(view, view.options.width, resolveColor(view.theme, view.options.color)),
    );
  },
});

export const area = defineChartType({
  type: "area",
  name: "Area",
  icon: '<path d="m3 14 6-6 5 4 7-8"/><path stroke="none" fill="currentColor" fill-opacity=".3" d="m3 14 6-6 5 4 7-8v16H3z"/>',
  options: lineOptions,
  extent: "close",
  paint(view) {
    if (view.from > view.to) return;
    inDevicePixels(view, () => {
      const color = resolveColor(view.theme, view.options.color);
      const base = bottomRow(view);
      const style = verticalGradient(view, [
        [0, fade(color, 32)],
        [base, fade(color, 2)],
      ]);
      paintCloses(view, view.options.width, color, { style, base });
    });
  },
});

const baselineOptions = {
  up: { kind: "color", label: "Above", default: "up" },
  down: { kind: "color", label: "Below", default: "down" },
  width: lineWidth,
  /** Percent of the pane height, measured from the bottom: 0 is the bottom edge, 100 the top. */
  level: { kind: "number", label: "Base level, % from bottom", default: 50, min: 0, max: 100 },
  /** Use `price` as the base instead of `level`. */
  fixed: { kind: "boolean", label: "Fixed base price", default: false },
  price: { kind: "number", label: "Base price", default: 0 },
} as const satisfies Fields;

/** The device pixel row where the colors change, kept inside the pane. */
const baseRow = (view: SeriesView<typeof baselineOptions>): number => {
  const { options, height, pixelRatio } = view;
  if (!options.fixed) return Math.round(height * (1 - options.level / 100) * pixelRatio);
  const y = view.y(options.price);
  // A log scale has no place for prices at or below zero. They are under everything visible.
  return Math.round(Math.min(height, Math.max(0, Number.isNaN(y) ? height : y)) * pixelRatio);
};

export const baseline = defineChartType({
  type: "baseline",
  name: "Baseline",
  icon: '<path d="m3 9 4-4 4 5 5 8 5-5"/><path stroke-dasharray="2 2.5" d="M3 12h18"/>',
  options: baselineOptions,
  extent: "close",
  paint(view) {
    if (view.from > view.to) return;
    inDevicePixels(view, () => {
      const up = resolveColor(view.theme, view.options.up);
      const down = resolveColor(view.theme, view.options.down);
      const base = baseRow(view);
      const bottom = bottomRow(view);
      const stroke = verticalGradient(view, [
        [base, up],
        [base, down],
      ]);
      const style = verticalGradient(view, [
        [0, fade(up, 32)],
        [base, fade(up, 4)],
        [base, fade(down, 4)],
        [bottom, fade(down, 32)],
      ]);
      paintCloses(view, view.options.width, stroke, { style, base });
    });
  },
});
