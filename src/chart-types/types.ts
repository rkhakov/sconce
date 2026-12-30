import type { Fields, FieldValues } from "../fields";
import type { Bar } from "../types";
import type { Theme } from "../view/theme";

export interface SeriesView<F extends Fields = Fields> {
  /** Clipped to the pane; units are CSS pixels. */
  readonly canvas: CanvasRenderingContext2D;
  readonly bars: readonly Bar[];
  /** First and last visible bar index, inclusive. */
  readonly from: number;
  readonly to: number;
  /** Distance between bar centers. Below 1 when many bars share a pixel. */
  readonly barSpacing: number;
  readonly width: number;
  readonly height: number;
  readonly pixelRatio: number;
  readonly theme: Theme;
  readonly options: FieldValues<F>;
  x(index: number): number;
  y(price: number): number;
}

export interface ChartTypeDefinition<F extends Fields = Fields> {
  /** Stable id stored in saved state. */
  type: string;
  name: string;
  /** Inner markup of a 24×24 stroke icon. */
  icon: string;
  options: F;
  /** Heikin-Ashi and friends: replace the bars before painting. Must return one bar per input bar. */
  transform?(bars: readonly Bar[]): readonly Bar[];
  /** `close` autoscales to closes only, `range` to highs and lows. */
  extent: "close" | "range";
  paint(view: SeriesView<F>): void;
}
