import type { ColoredValues, Plot, PlotOutput, Values } from "../indicators/types";
import type { PlotStyle } from "../state/types";
import { resolveColor, type Theme } from "../view/theme";
import { dashPattern } from "./shapes";

/** Where and how the plots of one indicator land on the canvas. */
export interface PlotView {
  canvas: CanvasRenderingContext2D;
  /** Visible bar indexes, inclusive. They may reach past the data for plots shifted right. */
  from: number;
  to: number;
  barSpacing: number;
  width: number;
  pixelRatio: number;
  theme: Theme;
  x(index: number): number;
  y(value: number): number;
}

/** Tested by `colors`: typed arrays have a `values` method of their own. */
export const isColored = (output: PlotOutput): output is ColoredValues => "colors" in output;

export const valuesOf = (output: PlotOutput | undefined): Values =>
  output === undefined ? [] : isColored(output) ? output.values : output;

/**
 * A straight line on whole device pixels, at least one of them wide. Otherwise it is blurred at
 * ratios such as 1.25. `start` is its edge and `center` where to stroke it.
 */
export const sharpLine = (pixelRatio: number, wanted = 1) => {
  const width = Math.max(1, Math.round(wanted * pixelRatio)) / pixelRatio;
  const start = (at: number) => Math.round(at * pixelRatio) / pixelRatio;
  return { width, start, center: (at: number) => start(at) + width / 2 };
};

export interface Extent {
  low: number;
  high: number;
  /** Only values above this count: 0 on a log scale, which cannot show the others. */
  above: number;
}

/** Range of the values in view, widening `extent`. */
export const extendRange = (extent: Extent, values: Values, from: number, to: number): void => {
  for (let i = Math.max(0, from), end = Math.min(values.length - 1, to); i <= end; i += 1) {
    const value = values[i]!;
    // False for NaN as well. An infinite value has no place on a scale.
    if (!(value > extent.above && value < Infinity)) continue;
    if (value < extent.low) extent.low = value;
    if (value > extent.high) extent.high = value;
  }
};

/** Without it a value between two gaps would have no length, and canvas skips it instead of a dot. */
const SLIVER = 0.01;

/**
 * Adds a line through the finite values. When several bars share a device pixel it draws the
 * lowest and highest of each column, which looks the same and keeps the path short.
 */
const traceLine = (view: PlotView, values: Values, offset: number): void => {
  const { canvas, x, y } = view;
  const from = Math.max(0, view.from - offset - 1);
  const to = Math.min(values.length - 1, view.to - offset + 1);
  const perColumn = Math.floor(1 / (view.barSpacing * view.pixelRatio));
  let pen = false;
  if (perColumn < 2) {
    for (let i = from; i <= to; i += 1) {
      const value = values[i]!;
      if (Number.isNaN(value)) {
        pen = false;
        continue;
      }
      if (!pen) canvas.moveTo(x(i + offset) - SLIVER, y(value));
      canvas.lineTo(x(i + offset), y(value));
      pen = true;
    }
    return;
  }
  // Columns start at multiples of their size so that panning does not reshuffle them.
  for (let start = from - (from % perColumn); start <= to; start += perColumn) {
    let low = Infinity;
    let high = -Infinity;
    for (let i = start; i < start + perColumn && i < values.length; i += 1) {
      const value = values[i]!;
      if (value < low) low = value;
      if (value > high) high = value;
    }
    if (low > high) {
      pen = false;
      continue;
    }
    const column = x(start + offset);
    if (!pen) canvas.moveTo(column - SLIVER, y(high));
    canvas.lineTo(column, y(high));
    canvas.lineTo(column, y(low));
    pen = true;
  }
};

const paintHistogram = (
  view: PlotView,
  output: PlotOutput,
  colors: readonly string[],
  offset: number,
): void => {
  const { canvas, pixelRatio: ratio } = view;
  const values = valuesOf(output);
  const picks = isColored(output) ? output.colors : null;
  const from = Math.max(0, view.from - offset);
  const to = Math.min(values.length - 1, view.to - offset);
  const base = Math.round(view.y(0) * ratio) / ratio;
  const wide = Math.max(1, Math.round(view.barSpacing * ratio * 0.72)) / ratio;
  const perColumn = Math.max(1, Math.floor(1 / (view.barSpacing * ratio)));
  colors.forEach((color, index) => {
    canvas.beginPath();
    for (let start = from - (from % perColumn); start <= to; start += perColumn) {
      // One rectangle per pixel column: the bar furthest from zero stands for the rest.
      let pick = -1;
      for (let i = Math.max(from, start); i < start + perColumn && i <= to; i += 1)
        if (
          !Number.isNaN(values[i]!) &&
          (pick < 0 || Math.abs(values[i]!) > Math.abs(values[pick]!))
        )
          pick = i;
      if (pick < 0 || (picks ? picks[pick] : 0) !== index) continue;
      const left = Math.round((view.x(start + offset) - wide / 2) * ratio) / ratio;
      const top = view.y(values[pick]!);
      canvas.rect(left, Math.min(top, base), wide, Math.max(Math.abs(base - top), 1 / ratio));
    }
    canvas.fillStyle = color;
    canvas.fill();
  });
};

/** Fills the area between two lines, split where they cross so that each side gets its color. */
const paintFill = (
  view: PlotView,
  first: Values,
  second: Values,
  offset: number,
  above: string,
  below: string,
): void => {
  const { canvas, x, y } = view;
  const from = Math.max(0, view.from - offset - 1);
  const to = Math.min(first.length - 1, view.to - offset + 1);
  const step = Math.max(1, Math.floor(1 / (view.barSpacing * view.pixelRatio)));
  type Edge = { x: number; a: number; b: number };
  let run: Edge[] = [];
  let side = 0;
  const flush = () => {
    if (run.length > 1) {
      canvas.beginPath();
      run.forEach((edge, i) => (i ? canvas.lineTo(edge.x, edge.a) : canvas.moveTo(edge.x, edge.a)));
      for (let i = run.length - 1; i >= 0; i -= 1) canvas.lineTo(run[i]!.x, run[i]!.b);
      canvas.fillStyle = side >= 0 ? above : below;
      canvas.fill();
    }
    run = [];
  };
  for (let i = from - (from % step); i <= to; i += step) {
    const a = first[i]!;
    const b = second[i]!;
    if (Number.isNaN(a) || Number.isNaN(b)) {
      flush();
      side = 0;
      continue;
    }
    const edge = { x: x(i + offset), a: y(a), b: y(b) };
    const next = Math.sign(a - b);
    const last = run.at(-1);
    if (last && side && next && next !== side) {
      const gap = last.b - last.a;
      const share = gap / (gap - (edge.b - edge.a));
      const cross = last.a + (edge.a - last.a) * share;
      const crossing = { x: last.x + (edge.x - last.x) * share, a: cross, b: cross };
      run.push(crossing);
      flush();
      run.push(crossing);
    }
    if (next) side = next;
    run.push(edge);
  }
  flush();
};

/** Plots in the order fills, histograms, lines, so that fills never cover a line. */
export const paintPlots = (
  view: PlotView,
  plots: readonly Plot[],
  outputs: Readonly<Record<string, PlotOutput>>,
  styles: Readonly<Record<string, PlotStyle>>,
  levelValue: (value: number | string) => number,
): void => {
  const { canvas, theme } = view;
  const order = { fill: 0, histogram: 1, level: 2, line: 3, dots: 4 };
  for (const plot of [...plots].sort((a, b) => order[a.kind] - order[b.kind])) {
    const style = styles[plot.id] ?? {};
    if (style.hidden) continue;
    const offset = plot.offset ?? 0;
    canvas.save();
    switch (plot.kind) {
      case "fill": {
        const source = plots.find((other) => other.id === plot.between[0]);
        const above = style.colors?.[0] ?? plot.color;
        const below = style.colors?.[1] ?? plot.colorBelow ?? above;
        canvas.globalAlpha = plot.opacity ?? 0.1;
        paintFill(
          view,
          valuesOf(outputs[plot.between[0]]),
          valuesOf(outputs[plot.between[1]]),
          source?.offset ?? 0,
          resolveColor(theme, above),
          resolveColor(theme, below),
        );
        break;
      }
      case "histogram": {
        const output = outputs[plot.id];
        if (!output) break;
        canvas.globalAlpha = plot.opacity ?? 1;
        paintHistogram(
          view,
          output,
          plot.colors.map((color, i) => resolveColor(theme, style.colors?.[i] ?? color)),
          offset,
        );
        break;
      }
      case "level": {
        const { width, center } = sharpLine(view.pixelRatio, style.width);
        const y = center(view.y(levelValue(plot.value)));
        canvas.beginPath();
        canvas.moveTo(0, y);
        canvas.lineTo(view.width, y);
        canvas.strokeStyle = resolveColor(theme, style.color ?? plot.color);
        canvas.lineWidth = width;
        canvas.setLineDash(dashPattern(style.dash ?? plot.dash ?? "dashed", width));
        canvas.stroke();
        break;
      }
      case "line": {
        const width = style.width ?? plot.width ?? 1.5;
        const dash = style.dash ?? plot.dash ?? "solid";
        canvas.beginPath();
        traceLine(view, valuesOf(outputs[plot.id]), offset);
        canvas.strokeStyle = resolveColor(theme, style.color ?? plot.color);
        canvas.lineWidth = width;
        canvas.lineJoin = "round";
        // Round ends would close the gaps between dots.
        if (dash === "solid") canvas.lineCap = "round";
        canvas.setLineDash(dashPattern(dash, width));
        canvas.stroke();
        break;
      }
      case "dots": {
        const values = valuesOf(outputs[plot.id]);
        const radius = (style.width ?? plot.width ?? 3) / 2;
        canvas.beginPath();
        const last = Math.min(values.length - 1, view.to - offset);
        for (let i = Math.max(0, view.from - offset); i <= last; i += 1) {
          if (Number.isNaN(values[i]!)) continue;
          const x = view.x(i + offset);
          const y = view.y(values[i]!);
          canvas.moveTo(x + radius, y);
          canvas.arc(x, y, radius, 0, Math.PI * 2);
        }
        canvas.fillStyle = resolveColor(theme, style.color ?? plot.color);
        canvas.fill();
        break;
      }
    }
    canvas.restore();
  }
};
