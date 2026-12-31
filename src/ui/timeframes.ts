import type { Chart } from "../chart/chart";
import { parseTimeframe, timeframeMs } from "../data/timeframe";
import type { Timeframe, TimeframeUnit } from "../types";
import type { Translate } from "./messages";

export const DEFAULT_TIMEFRAMES: readonly Timeframe[] = [
  "1m",
  "3m",
  "5m",
  "15m",
  "30m",
  "1h",
  "2h",
  "4h",
  "12h",
  "1d",
  "1w",
  "1M",
];

/** `4h`, `1D` … in the interface language. */
export const timeframeText = (t: Translate, timeframe: Timeframe): string => {
  const { count: n, unit } = parseTimeframe(timeframe);
  const texts: Record<TimeframeUnit, string> = {
    s: t("{n}s", { n }),
    m: t("{n}m", { n }),
    h: t("{n}h", { n }),
    d: t("{n}D", { n }),
    w: t("{n}W", { n }),
    M: t("{n}M", { n }),
  };
  return texts[unit];
};

export const timeframeGroup = (t: Translate, timeframe: Timeframe): string => {
  const { unit } = parseTimeframe(timeframe);
  if (unit === "s") return t("Seconds");
  if (unit === "m") return t("Minutes");
  return unit === "h" ? t("Hours") : t("Days");
};

export const sortTimeframes = (list: Iterable<Timeframe>): Timeframe[] =>
  [...new Set(list)].sort((a, b) => timeframeMs(a) - timeframeMs(b));

/** What the user can switch a chart to. Without a list from anywhere, only what it shows now. */
export const offeredTimeframes = (
  chart: Chart,
  fallback: readonly Timeframe[] | undefined,
): readonly Timeframe[] => {
  const own = chart.symbolInfo?.timeframes;
  const list = own?.length ? own : (fallback ?? (chart.feed ? DEFAULT_TIMEFRAMES : []));
  return sortTimeframes([...list, chart.timeframe]);
};
