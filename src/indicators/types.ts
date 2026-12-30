import type { Fields, FieldValues } from "../fields";
import type { Dash } from "../paint/shapes";
import type { Bar, Timeframe } from "../types";

/** One value per bar. `NaN` leaves a gap. */
export type Values = ArrayLike<number>;

/** A histogram may color each bar by an index into its plot's `colors`. */
export interface ColoredValues {
  values: Values;
  colors: ArrayLike<number>;
}

export type PlotOutput = Values | ColoredValues;

interface PlotBase {
  id: string;
  label: string;
  /** Move the plot this many bars to the right. Ichimoku's leading spans use it. */
  offset?: number;
}

/** Colors are CSS colors, theme tokens (`"up"`, `"series1"`) or tokens with opacity (`"up/50"`). */
export interface LinePlot extends PlotBase {
  kind: "line";
  color: string;
  width?: number;
  dash?: Dash;
}
export interface HistogramPlot extends PlotBase {
  kind: "histogram";
  colors: readonly string[];
  opacity?: number;
}
export interface DotsPlot extends PlotBase {
  kind: "dots";
  color: string;
  width?: number;
}
/** Fills between two line plots. With `colorBelow`, that color is used where the first is lower. */
export interface FillPlot extends PlotBase {
  kind: "fill";
  between: readonly [string, string];
  color: string;
  colorBelow?: string;
  opacity?: number;
}
/** A horizontal guide such as RSI 70. `value` may name a number parameter. */
export interface LevelPlot extends PlotBase {
  kind: "level";
  value: number | string;
  color: string;
  dash?: Dash;
}

export type Plot = LinePlot | HistogramPlot | DotsPlot | FillPlot | LevelPlot;

export interface IndicatorContext {
  /** IANA zone that decides where a trading day starts. VWAP resets on it. */
  timezone: string;
  /** Timeframe of the bars passed to `compute`. */
  timeframe: Timeframe;
}

export interface IndicatorDefinition<P extends Fields = Fields> {
  /** Stable id stored in saved state. */
  type: string;
  name: string;
  /** Shown in the legend before the parameters. */
  shortName: string;
  /** `overlay` draws over the candles, `pane` gets its own pane under them. */
  placement: "overlay" | "pane";
  params: P;
  /** A function when plots depend on parameters, for example an offset or a plot count. */
  plots: readonly Plot[] | ((params: FieldValues<P>) => readonly Plot[]);
  /**
   * Values for every line, histogram and dots plot, keyed by plot id and aligned with `bars`.
   * Called again whenever the data or parameters change; it must not keep state between calls.
   */
  compute(
    bars: readonly Bar[],
    params: FieldValues<P>,
    context: IndicatorContext,
  ): Record<string, PlotOutput>;
  /** Fixed value range, such as 0 to 100 for RSI. Default: fit the visible values. */
  range?: { min: number; max: number };
  /**
   * An overlay that must not share the price scale, such as volume. It is drawn in this fraction
   * of the pane, measured from the bottom.
   */
  ownScale?: number;
  /**
   * Decimal places of values. Default: the price format for overlays; for panes, as many as it takes
   * to tell apart the values in view.
   */
  precision?: number;
  /** Compact numbers (1.2M) in the legend and on the axis. */
  compact?: boolean;
}
