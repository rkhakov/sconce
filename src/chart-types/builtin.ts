import { area, baseline, line } from "./line";
import { bars, candles, heikinAshi, hollowCandles } from "./ohlc";
import type { ChartTypeDefinition } from "./types";

export const builtinChartTypes: readonly ChartTypeDefinition[] = [
  candles,
  hollowCandles,
  bars,
  line,
  area,
  baseline,
  heikinAshi,
];
