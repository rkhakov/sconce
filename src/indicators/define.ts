import type { Fields, NumberField, SelectField } from "../fields";
import type { Bar } from "../types";
import type { IndicatorDefinition } from "./types";

/** Declares an indicator. Its parameters are typed from `params`: a number field is a `number`. */
export const defineIndicator = <const P extends Fields>(
  definition: IndicatorDefinition<P>,
): IndicatorDefinition<P> => definition;

const priceSources = {
  close: { label: "Close", read: (bar: Bar) => bar.close },
  open: { label: "Open", read: (bar: Bar) => bar.open },
  high: { label: "High", read: (bar: Bar) => bar.high },
  low: { label: "Low", read: (bar: Bar) => bar.low },
  hl2: { label: "(High + Low) / 2", read: (bar: Bar) => (bar.high + bar.low) / 2 },
  hlc3: {
    label: "(High + Low + Close) / 3",
    read: (bar: Bar) => (bar.high + bar.low + bar.close) / 3,
  },
  ohlc4: {
    label: "(Open + High + Low + Close) / 4",
    read: (bar: Bar) => (bar.open + bar.high + bar.low + bar.close) / 4,
  },
};

export type PriceSource = keyof typeof priceSources;

/** The "Source" setting: which price of each bar an indicator reads. */
export const sourceField = (value: PriceSource = "close"): SelectField<PriceSource> => ({
  kind: "select",
  label: "Source",
  default: value,
  options: (Object.keys(priceSources) as PriceSource[]).map((source) => ({
    value: source,
    label: priceSources[source].label,
  })),
});

/** One price per bar. */
export const sourceValues = (bars: readonly Bar[], source: PriceSource): Float64Array => {
  const { read } = priceSources[source];
  const values = new Float64Array(bars.length);
  bars.forEach((bar, i) => {
    values[i] = read(bar);
  });
  return values;
};

/** A setting that counts bars: whole numbers from 1. */
export const lengthField = (value: number, label = "Length"): NumberField => ({
  kind: "number",
  label,
  default: value,
  min: 1,
  max: 5000,
  step: 1,
});
