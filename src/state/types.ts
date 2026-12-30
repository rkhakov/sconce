import type { Drawing } from "../drawings/types";
import type { FieldValue } from "../fields";
import type { Dash } from "../paint/shapes";
import type { ScaleMode, Timeframe } from "../types";
import type { ThemeColors } from "../view/theme";

/** User overrides of one indicator plot. */
export interface PlotStyle {
  color?: string;
  /** Histogram colors in the order the plot declares them; for a fill, `color` and `colorBelow`. */
  colors?: readonly string[];
  width?: number;
  dash?: Dash;
  hidden?: boolean;
}

/** An indicator as it is stored in saved state. Never mutated; edits produce a new object. */
export interface IndicatorState {
  readonly id: string;
  readonly type: string;
  readonly params: Readonly<Record<string, FieldValue>>;
  readonly styles: Readonly<Record<string, PlotStyle>>;
  readonly visible: boolean;
  /** `main` draws over the candles, `own` in a pane of its own. */
  readonly pane: "main" | "own";
  /**
   * Compute on a longer timeframe than the chart shows. Values appear once their bar has closed, so
   * history never shows something that was not known at the time.
   */
  readonly timeframe: Timeframe | null;
}

/**
 * What a saved set of drawings or indicators belongs to. `chart` keeps one set whatever is shown,
 * `symbol` one per symbol, `symbol+timeframe` one per symbol and timeframe.
 */
export type Scope = "chart" | "symbol" | "symbol+timeframe";

/** Everything needed to restore a chart. Plain JSON. */
export interface ChartState {
  version: 1;
  symbol: string;
  timeframe: Timeframe;
  chartType: string;
  /** Changed options of each chart type, by type. */
  chartTypeOptions: Record<string, Record<string, FieldValue>>;
  scaleMode: ScaleMode;
  /** Theme tokens changed for this chart only. */
  colors: Partial<ThemeColors>;
  barSpacing: number;
  /** Relative pane heights: `main` and one entry per indicator pane. */
  paneWeights: Record<string, number>;
  /** Keyed by scope: `""`, `"BTCUSDT"` or `"BTCUSDT|1h"`. */
  indicators: Record<string, readonly IndicatorState[]>;
  drawings: Record<string, readonly Drawing[]>;
}
