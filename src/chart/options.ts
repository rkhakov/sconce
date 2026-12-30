import type { FieldValue } from "../fields";
import type { IndicatorInit } from "../indicators/manager";
import type { Marker } from "../paint/markers";
import type { ChartState, Scope } from "../state/types";
import type {
  BarInput,
  CrosshairMode,
  Datafeed,
  PriceFormat,
  ScaleMode,
  Timeframe,
} from "../types";
import { checkPriceFormat } from "../view/format";
import type { ThemeColors } from "../view/theme";
import type { Overlay } from "./render";

/** Settings that `chart.setOptions` can change at any time. */
export interface ChartSettings {
  /** Id of a registered chart type. Built in: candles, hollowCandles, bars, line, area, baseline, heikinAshi. */
  chartType: string;
  scaleMode: ScaleMode;
  /** `auto` follows the page's CSS `color-scheme`. */
  theme: "auto" | "light" | "dark";
  /** Theme tokens for this chart only. They win over CSS variables and are part of saved state. */
  colors: Partial<ThemeColors>;
  /** IANA time zone of the time axis for intraday bars. Default: the browser's. */
  timezone: string;
  /**
   * Time zone in which the exchange counts days. Dates daily bars and resets VWAP. A feed's
   * `SymbolInfo.timezone` wins over it. Default: UTC.
   */
  exchangeTimezone: string;
  /** BCP 47 tag for dates and numbers. Default: the browser's. */
  locale: string;
  /** Default: the feed's, or measured from the bars. */
  priceFormat: PriceFormat | null;
  /** Replaces price text everywhere, for example to add a currency or to mask it. */
  formatPrice: ((price: number) => string) | null;
  crosshair: CrosshairMode;
  grid: boolean;
  lastPriceLine: boolean;
  /** Turn off when the chart sits in a scrolling page. Pinch and Ctrl+wheel keep zooming. */
  wheelZoom: boolean;
}

/** What a chart starts with, and where a setting goes back to when a framework removes its option. */
export const defaultSettings = (): ChartSettings => ({
  chartType: "candles",
  scaleMode: "linear",
  theme: "auto",
  colors: {},
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  exchangeTimezone: "UTC",
  locale: navigator.language,
  priceFormat: null,
  formatPrice: null,
  crosshair: "normal",
  grid: true,
  lastPriceLine: true,
  wheelZoom: true,
});

/** Throws for a time zone or a locale that does not exist, and for an impossible price format. */
export const checkSettings = (settings: ChartSettings): void => {
  const { timezone, exchangeTimezone, locale, priceFormat } = settings;
  try {
    Intl.getCanonicalLocales(locale);
  } catch {
    // Not every engine says which locale it refuses.
    throw new RangeError(`Invalid locale "${locale}"`);
  }
  for (const timeZone of [timezone, exchangeTimezone])
    new Intl.DateTimeFormat(locale, { timeZone });
  if (priceFormat) checkPriceFormat(priceFormat);
};

export interface ChartOptions extends Partial<ChartSettings> {
  symbol?: string;
  timeframe?: Timeframe;
  /** Loads and updates bars. Without it, pass `data` or call `setData`. */
  feed?: Datafeed;
  data?: readonly BarInput[];
  /** Options of the chart types, by type: `{ line: { width: 3 } }`. */
  chartTypeOptions?: Record<string, Record<string, FieldValue>>;
  /** Shown on a market that has no saved indicators yet. */
  indicators?: readonly (string | IndicatorInit)[];
  /** Which drawings a chart shows as it moves between markets. Default: one set per symbol. */
  drawingScope?: Scope;
  /** Default: one set for the chart, whatever it shows. */
  indicatorScope?: Scope;
  /** See `Chart.setMarkers`. */
  markers?: readonly Marker[];
  /** See `Chart.setOverlay`. */
  overlays?: Readonly<Record<string, Overlay>>;
  /** A state from `getState`, or its JSON. Wins over the options it covers. */
  state?: ChartState;
}
