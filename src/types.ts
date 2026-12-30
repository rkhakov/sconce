/** One candle. `time` is the bar-open timestamp in UTC milliseconds. */
export interface Bar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

/** What hosts pass in. A missing volume is stored as 0. */
export type BarInput = Omit<Bar, "volume"> & { volume?: number };

export type TimeframeUnit = "s" | "m" | "h" | "d" | "w" | "M";

/** Count and unit, for example `"5m"`, `"4h"`, `"1d"`, `"1w"`, `"1M"`. Minutes are `m`, months are `M`. */
export type Timeframe = `${number}${TimeframeUnit}`;

/** UTC milliseconds, both ends inclusive. */
export interface TimeRange {
  from: number;
  to: number;
}

export interface PriceFormat {
  /** Decimal places shown. */
  precision: number;
  /** Smallest price step. Dragged drawings and axis ticks land on it. */
  minMove: number;
}

export interface SymbolInfo {
  symbol: string;
  name?: string;
  exchange?: string;
  /** Free-form category shown in symbol search, such as "crypto" or "stock". */
  type?: string;
  /** Exchange time zone (IANA). Daily and longer bars are dated in it. Default: UTC. */
  timezone?: string;
  priceFormat?: PriceFormat;
  /** Timeframes this symbol can be requested in. Default: the chart's own list. */
  timeframes?: readonly Timeframe[];
}

export interface BarsRequest {
  symbol: string;
  timeframe: Timeframe;
  /** Return bars with `time < before`. Absent on the first request: return the latest bars. */
  before?: number;
  /** How many bars the chart would like. Returning more or fewer is fine. */
  limit: number;
  /** Aborted when the symbol or timeframe changes before the request settles. */
  signal: AbortSignal;
}

export interface BarsPage {
  /** Ascending by time. */
  bars: readonly BarInput[];
  /** False once there is nothing older than this page. */
  hasMore: boolean;
}

/** The library never fetches data. A host implements this, or passes bars with `setData`. */
export interface Datafeed {
  getBars(request: BarsRequest): Promise<BarsPage>;
  /**
   * Live updates. A bar with the time of the last bar replaces it, a later one is appended.
   * Returns the unsubscribe function.
   */
  subscribe?(
    request: { symbol: string; timeframe: Timeframe },
    onBar: (bar: BarInput) => void,
  ): () => void;
  resolveSymbol?(symbol: string): Promise<SymbolInfo>;
  /** Powers the symbol search box. Without it the box accepts any text. */
  searchSymbols?(query: string): Promise<readonly SymbolInfo[]>;
}

export type ScaleMode = "linear" | "log" | "percent" | "indexed";
export type CrosshairMode = "normal" | "magnet" | "hidden";
export type MagnetMode = "off" | "weak" | "strong";

/** A point on the chart in data terms. Survives zoom, reload and timeframe changes. */
export interface Anchor {
  time: number;
  price: number;
}

/** A position in CSS pixels, relative to the top left of a pane. */
export interface Point {
  x: number;
  y: number;
}
