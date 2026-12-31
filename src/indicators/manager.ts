import { bucketStart, parseTimeframe, resample, stepTime, timeframeMs } from "../data/timeframe";
import {
  fieldDefaults,
  parseFieldValues,
  type FieldValue,
  type FieldValues,
  type Fields,
} from "../fields";
import { createId } from "../id";
import { isColored, valuesOf } from "../paint/plots";
import { createRegistry } from "../registry";
import type { ChartDocument } from "../state/document";
import type { IndicatorState } from "../state/types";
import type { Bar, Timeframe } from "../types";
import { builtinIndicators } from "./builtin";
import type { IndicatorDefinition, LinePlot, Plot, PlotOutput } from "./types";

export const indicatorRegistry = createRegistry<IndicatorDefinition>(builtinIndicators);

/** Makes an indicator available to every chart on the page, by its `type`. */
export const registerIndicator = <P extends Fields>(definition: IndicatorDefinition<P>): void =>
  indicatorRegistry.register(definition as IndicatorDefinition);

export interface IndicatorInit extends Partial<Omit<IndicatorState, "type">> {
  type: string;
}

interface IndicatorSource {
  bars: readonly Bar[];
  /** Grows with every change to `bars`. */
  version: number;
  timeframe: Timeframe;
  timezone: string;
}

/** An indicator with its values for the current bars. */
export interface ComputedIndicator {
  state: IndicatorState;
  definition: IndicatorDefinition;
  params: FieldValues<Fields>;
  plots: readonly Plot[];
  outputs: Readonly<Record<string, PlotOutput>>;
}

interface CacheEntry extends ComputedIndicator {
  source: IndicatorSource;
  /** Milliseconds that computing it took. */
  cost: number;
}

/** The value drawn at a bar, or NaN. */
export const plotValue = (indicator: ComputedIndicator, plot: Plot, index: number): number =>
  valuesOf(indicator.outputs[plot.id])[index - (plot.offset ?? 0)] ?? NaN;

export const levelValue = (params: FieldValues<Fields>, value: number | string): number =>
  typeof value === "number" ? value : (params[value] as number);

/**
 * Values computed on longer bars, laid over the chart's bars. Each chart bar gets the value of the
 * last long bar that had closed by then. Plots are moved by whole long bars.
 */
const computeOnTimeframe = (
  source: IndicatorSource,
  timeframe: Timeframe,
  plots: readonly Plot[],
  compute: (bars: readonly Bar[]) => Record<string, PlotOutput>,
): Pick<ComputedIndicator, "plots" | "outputs"> => {
  const { bars, timezone } = source;
  const long = resample(bars, timeframe, timezone);
  const outputs = compute(long);
  const indexes = new Int32Array(bars.length);
  let bucket = -1;
  /** Chart bars inside the long ones that are whole. The first and the last may be cut off. */
  let inside = 0;
  for (let i = 0; i < bars.length; i += 1) {
    const time = bars[i]!.time;
    if (bucket + 1 < long.length && time >= long[bucket + 1]!.time) bucket += 1;
    if (bucket > 0 && bucket < long.length - 1) inside += 1;
    // Only the last bar of a bucket can close it, and it does so by the clock: when trading pauses
    // before the bucket ends, nobody knew yet that no other bar would follow.
    const last = i === bars.length - 1 || bars[i + 1]!.time >= (long[bucket + 1]?.time ?? Infinity);
    const end = stepTime(time, source.timeframe, 1, timezone);
    const closed = last && bucketStart(end, timeframe, timezone) > long[bucket]!.time;
    indexes[i] = closed ? bucket : bucket - 1;
  }
  const spread = (from: ArrayLike<number>, blank = NaN) =>
    Float64Array.from(indexes, (index) => from[index] ?? blank);
  // A day of stocks has 7 hourly bars, not 24.
  const barsPerLong =
    long.length > 2
      ? inside / (long.length - 2)
      : timeframeMs(timeframe) / timeframeMs(source.timeframe);
  return {
    plots: plots.map((plot) => ({ ...plot, offset: Math.round((plot.offset ?? 0) * barsPerLong) })),
    outputs: Object.fromEntries(
      Object.entries(outputs).map(([id, output]) => [
        id,
        isColored(output)
          ? { values: spread(output.values), colors: spread(output.colors, 0) }
          : spread(output),
      ]),
    ),
  };
};

/** The indicators of one chart: `chart.indicators`. */
export class IndicatorManager {
  readonly #document: ChartDocument;
  readonly #source: () => IndicatorSource;
  readonly #onError: (error: Error) => void;
  #cache = new Map<string, CacheEntry>();

  constructor(
    document: ChartDocument,
    source: () => IndicatorSource,
    onError: (error: Error) => void,
  ) {
    this.#document = document;
    this.#source = source;
    this.#onError = onError;
  }

  /** In drawing order; panes appear in the same order from top to bottom. */
  get list(): readonly IndicatorState[] {
    return this.#document.indicators;
  }

  get(id: string): IndicatorState | undefined {
    return this.list.find((indicator) => indicator.id === id);
  }

  /** Returns the id. Throws when `type` is not registered or `timeframe` is not a timeframe. */
  add(init: string | IndicatorInit): string {
    const state = createIndicator(init, this.list);
    this.#document.indicators = [...this.list, state];
    return state.id;
  }

  /** `params` and `styles` are merged with the current ones. Throws for a wrong `timeframe`. */
  update(id: string, patch: Partial<Omit<IndicatorState, "id" | "type">>): void {
    const { timeframe = null } = patch;
    if (timeframe !== null) parseTimeframe(timeframe);
    this.#document.indicators = this.list.map((indicator) =>
      indicator.id === id
        ? {
            ...indicator,
            ...patch,
            // The same object when nothing in it changed: values are only recomputed for new ones.
            params: patch.params ? { ...indicator.params, ...patch.params } : indicator.params,
            styles: { ...indicator.styles, ...patch.styles },
          }
        : indicator,
    );
  }

  remove(id: string): void {
    this.#document.indicators = this.list.filter((indicator) => indicator.id !== id);
  }

  /** Moves an indicator, and its pane, to another place in `list`. */
  move(id: string, index: number): void {
    const moved = this.get(id);
    if (!moved) return;
    const rest = this.list.filter((indicator) => indicator !== moved);
    this.#document.indicators = [...rest.slice(0, index), moved, ...rest.slice(index)];
  }

  /** Milliseconds that recomputing all indicators takes. @internal */
  get cost(): number {
    return [...this.#cache.values()].reduce((sum, { cost }) => sum + cost, 0);
  }

  /**
   * Indicators with values for the current bars. Saved indicators whose type is not registered are
   * left out here but stay in `list`, so saving does not lose them.
   */
  computed(): readonly ComputedIndicator[] {
    const source = this.#source();
    const next = new Map<string, CacheEntry>();
    const errors: Error[] = [];
    for (const state of this.list) {
      const definition = indicatorRegistry.get(state.type);
      if (!definition) continue;
      const cached = this.#cache.get(state.id);
      const fresh =
        cached &&
        cached.definition === definition &&
        cached.source.version === source.version &&
        cached.source.timeframe === source.timeframe &&
        cached.source.timezone === source.timezone &&
        cached.state.params === state.params &&
        cached.state.timeframe === state.timeframe;
      if (fresh) {
        next.set(state.id, { ...cached, state });
        continue;
      }
      const start = performance.now();
      const computed = this.#compute(state, definition, source, errors);
      next.set(state.id, { ...computed, source, cost: performance.now() - start });
    }
    this.#cache = next;
    // Reported last: a listener may change the list, and the chart then calls this method again.
    for (const error of errors) this.#onError(error);
    return [...this.#cache.values()];
  }

  #compute(
    state: IndicatorState,
    definition: IndicatorDefinition,
    source: IndicatorSource,
    errors: Error[],
  ): ComputedIndicator {
    const params = parseFieldValues(definition.params, state.params);
    let plots: readonly Plot[] = [];
    const { timezone } = source;
    const longer =
      state.timeframe && timeframeMs(state.timeframe) > timeframeMs(source.timeframe)
        ? state.timeframe
        : null;
    const compute = (bars: readonly Bar[]) =>
      definition.compute(bars, params, { timezone, timeframe: longer ?? source.timeframe });
    try {
      plots = plotsOf(state);
      if (!longer) return { state, definition, params, plots, outputs: compute(source.bars) };
      return { state, definition, params, ...computeOnTimeframe(source, longer, plots, compute) };
    } catch (cause) {
      // Definitions can come from plugins. One that throws must not stop the chart from drawing.
      errors.push(new Error(`Indicator "${state.type}" failed`, { cause }));
      return { state, definition, params, plots, outputs: {} };
    }
  }
}

const plotsOf = (state: IndicatorState): readonly Plot[] => {
  const definition = indicatorRegistry.get(state.type);
  if (!definition) return [];
  return typeof definition.plots === "function"
    ? definition.plots(parseFieldValues(definition.params, state.params))
    : definition.plots;
};

/** A plugin whose `plots` throws has none. The error is reported when the indicator is computed. */
const linesOf = (state: IndicatorState): readonly LinePlot[] => {
  try {
    return plotsOf(state).filter((plot) => plot.kind === "line");
  } catch {
    return [];
  }
};

const LINE_COLORS = [
  "series1",
  "series2",
  "series3",
  "series4",
  "series5",
  "series6",
  "series7",
  "series8",
];

/**
 * A new average over the candles gets a color none of the others has, so that EMA 20 and EMA 50 can
 * be told apart. Indicators with several lines keep the colors that belong together.
 */
const distinctStyles = (
  state: IndicatorState,
  others: readonly IndicatorState[],
): IndicatorState["styles"] => {
  const lines = linesOf(state);
  if (state.pane !== "main" || lines.length !== 1) return {};
  const used = others
    .filter((other) => other.pane === "main")
    .flatMap((other) => linesOf(other).map((plot) => other.styles[plot.id]?.color ?? plot.color));
  const [line] = lines;
  const free = LINE_COLORS.find((color) => !used.includes(color));
  return used.includes(line!.color) && free ? { [line!.id]: { color: free } } : {};
};

/** Fills in defaults. `others` are the indicators it will be shown with. */
export const createIndicator = (
  init: string | IndicatorInit,
  others: readonly IndicatorState[],
): IndicatorState => {
  const given: IndicatorInit = typeof init === "string" ? { type: init } : init;
  const definition = indicatorRegistry.get(given.type);
  if (!definition) throw new Error(`Unknown indicator type "${given.type}"`);
  const { timeframe = null } = given;
  if (timeframe !== null) parseTimeframe(timeframe);
  const state: IndicatorState = {
    id: given.id ?? createId(),
    type: given.type,
    params: {
      ...(fieldDefaults(definition.params) as Record<string, FieldValue>),
      ...given.params,
    },
    styles: {},
    visible: given.visible ?? true,
    pane: given.pane ?? (definition.placement === "overlay" ? "main" : "own"),
    timeframe,
  };
  return { ...state, styles: given.styles ?? distinctStyles(state, others) };
};
