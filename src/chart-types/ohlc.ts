import type { Fields } from "../fields";
import type { Bar } from "../types";
import { resolveColor } from "../view/theme";
import { defineChartType } from "./define";
import { columnLocator, inDevicePixels, type Surface } from "./device";
import type { SeriesView } from "./types";

const upDown = {
  up: { kind: "color", label: "Up", default: "up" },
  down: { kind: "color", label: "Down", default: "down" },
} as const satisfies Fields;

/** Device pixels. The full body is `stem + 2 * side` wide, which keeps the stem centered. */
interface Widths {
  stem: number;
  side: number;
}

/** Depends on the spacing alone, so bars keep their width while panning. */
const barWidths = (spacing: number, pixelRatio: number): Widths => {
  const stem = Math.max(1, Math.floor(Math.min(pixelRatio, spacing / 4)));
  // Rounding brings neighbors as close as floor(spacing); staying 1 below that keeps a gap.
  const body = Math.min(spacing * 0.85, spacing - 1);
  return { stem, side: Math.max(0, Math.floor((body - stem) / 2)) };
};

/** Whether bars `first` to `last`, painted as one, count as rising. */
type Rises = (bars: readonly Bar[], first: number, last: number) => boolean;

const closesAboveOpen: Rises = (bars, first, last) => bars[last]!.close >= bars[first]!.open;
const closesAbovePrevious: Rises = (bars, first, last) =>
  bars[last]!.close >= (bars[first - 1]?.close ?? bars[first]!.open);

/** Adds one bar to the current path. `left` is the left edge of its stem. */
type AddBar = (view: Surface, bar: Bar, left: number, widths: Widths) => void;

const row = (view: Surface, price: number) => Math.round(view.y(price) * view.pixelRatio);

const addCandle: AddBar = (view, bar, left, { stem, side }) => {
  const high = row(view, bar.high);
  const top = row(view, Math.max(bar.open, bar.close));
  const bottom = row(view, Math.min(bar.open, bar.close));
  view.canvas.rect(left, high, stem, row(view, bar.low) - high);
  view.canvas.rect(left - side, top, stem + 2 * side, Math.max(1, bottom - top));
};

const addHollowCandle: AddBar = (view, bar, left, widths) => {
  if (bar.close < bar.open) return addCandle(view, bar, left, widths);
  const { canvas } = view;
  const { stem, side } = widths;
  const high = row(view, bar.high);
  const top = row(view, bar.close);
  const bottom = Math.max(top + 1, row(view, bar.open));
  canvas.rect(left, high, stem, top - high);
  canvas.rect(left, bottom, stem, Math.max(0, row(view, bar.low) - bottom));
  canvas.rect(left - side, top, stem + 2 * side, bottom - top);
  const holeWidth = 2 * side - stem;
  const holeHeight = bottom - top - 2 * stem;
  if (holeWidth > 0 && holeHeight > 0) {
    // The negative width reverses the winding, which cuts the hole out of the body.
    canvas.rect(left + side, top + stem, -holeWidth, holeHeight);
  }
};

const addTicks: AddBar = (view, bar, left, { stem, side }) => {
  // Every edge is offset the same way, so a tick at the high or low is flush with the stem's end.
  const edge = (price: number) => Math.round(view.y(price) * view.pixelRatio - stem / 2);
  const high = edge(bar.high);
  view.canvas.rect(left, high, stem, edge(bar.low) + stem - high);
  view.canvas.rect(left - side, edge(bar.open), side, stem);
  view.canvas.rect(left + stem, edge(bar.close), side, stem);
};

/** One-pixel high-low lines. Bars that share a pixel column are merged into one. */
const addRangeLines = (view: Surface, rises: Rises, rising: boolean) => {
  const { canvas, bars, from, to } = view;
  const columnOf = columnLocator(view);
  let next: number;
  for (let first = from; first <= to; first = next) {
    const column = columnOf(first);
    let { high, low } = bars[first]!;
    for (next = first + 1; next <= to && columnOf(next) === column; next++) {
      const bar = bars[next]!;
      if (bar.high > high) high = bar.high;
      if (bar.low < low) low = bar.low;
    }
    if (rises(bars, first, next - 1) !== rising) continue;
    const top = row(view, high);
    canvas.rect(column, top, 1, Math.max(1, row(view, low) - top));
  }
};

const paintOhlc = (view: SeriesView<typeof upDown>, rises: Rises, addBar: AddBar) =>
  inDevicePixels(view, () => {
    const { canvas, bars, from, to, theme, options, pixelRatio } = view;
    const widths = barWidths(view.barSpacing * pixelRatio, pixelRatio);
    for (const rising of [true, false]) {
      canvas.fillStyle = resolveColor(theme, rising ? options.up : options.down);
      canvas.beginPath();
      if (widths.side === 0) {
        addRangeLines(view, rises, rising);
      } else {
        for (let i = from; i <= to; i++) {
          if (rises(bars, i, i) !== rising) continue;
          const left = Math.round(view.x(i) * pixelRatio - widths.stem / 2);
          addBar(view, bars[i]!, left, widths);
        }
      }
      canvas.fill();
    }
  });

export const candles = defineChartType({
  type: "candles",
  name: "Candles",
  icon: '<path d="M8 3v4M8 16v5M16 4v5M16 17v3"/><path fill="currentColor" d="M5.5 7h5v9h-5zM13.5 9h5v8h-5z"/>',
  options: upDown,
  extent: "range",
  paint: (view) => paintOhlc(view, closesAboveOpen, addCandle),
});

/** Body hollow when the bar closed above its open; colored by the close against the one before. */
export const hollowCandles = defineChartType({
  type: "hollowCandles",
  name: "Hollow candles",
  icon: '<path d="M8 3v4M8 16v5M16 4v5M16 17v3M5.5 7h5v9h-5zM13.5 9h5v8h-5z"/>',
  options: upDown,
  extent: "range",
  paint: (view) => paintOhlc(view, closesAbovePrevious, addHollowCandle),
});

export const bars = defineChartType({
  type: "bars",
  name: "Bars",
  icon: '<path d="M8 4v16M4 16h4M8 8h4M17 3v15M13 7h4M17 14h4"/>',
  options: upDown,
  extent: "range",
  paint: (view) => paintOhlc(view, closesAboveOpen, addTicks),
});

/** Averaged candles that smooth out noise. The prices shown are not traded prices. */
export const heikinAshi = defineChartType({
  type: "heikinAshi",
  name: "Heikin Ashi",
  icon: '<path d="M5 12v3M5 20v1M12 7v2M12 16v2M19 3v2M19 12v2"/><path fill="currentColor" d="M3 15h4v5H3zM10 9h4v7h-4zM17 5h4v7h-4z"/>',
  options: upDown,
  extent: "range",
  transform(source) {
    let previous: Bar | undefined;
    return source.map((bar) => {
      const open = previous ? (previous.open + previous.close) / 2 : (bar.open + bar.close) / 2;
      const close = (bar.open + bar.high + bar.low + bar.close) / 4;
      previous = {
        ...bar,
        open,
        high: Math.max(bar.high, open),
        low: Math.min(bar.low, open),
        close,
      };
      return previous;
    });
  },
  paint: (view) => paintOhlc(view, closesAboveOpen, addCandle),
});
