import { isTimeframe } from "../data/timeframe";
import type { Drawing } from "../drawings/types";
import type { FieldValue } from "../fields";
import type { ScaleMode } from "../types";
import { THEME_TOKENS } from "../view/theme";
import type { ChartState, IndicatorState, PlotStyle } from "./types";

type Json = Record<string, unknown>;

/** Reports where in the document the problem is, for example `drawings.BTCUSDT[2].points`. */
export class StateError extends Error {
  constructor(path: string, expected: string) {
    super(`Invalid saved state: ${path} must be ${expected}`);
    this.name = "StateError";
  }
}

export const object = (value: unknown, path: string): Json => {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new StateError(path, "an object");
  return value as Json;
};

export const array = (value: unknown, path: string): unknown[] => {
  if (!Array.isArray(value)) throw new StateError(path, "an array");
  return value;
};

const string = (value: unknown, path: string): string => {
  if (typeof value !== "string") throw new StateError(path, "a string");
  return value;
};

export const boolean = (value: unknown, path: string): boolean => {
  if (typeof value !== "boolean") throw new StateError(path, "true or false");
  return value;
};

export const number = (value: unknown, path: string): number => {
  if (typeof value !== "number" || !Number.isFinite(value))
    throw new StateError(path, "a finite number");
  return value;
};

const positive = (value: unknown, path: string): number => {
  if (number(value, path) <= 0) throw new StateError(path, "above 0");
  return value as number;
};

export const oneOf = <T extends string>(value: unknown, choices: readonly T[], path: string): T => {
  if (!choices.includes(value as T)) throw new StateError(path, `one of ${choices.join(", ")}`);
  return value as T;
};

/** Leaves out what is undefined, as JSON does: a live state may still hold it. */
const record = <T>(
  value: unknown,
  path: string,
  parse: (entry: unknown, path: string) => T,
): Record<string, T> =>
  Object.fromEntries(
    Object.entries(object(value, path))
      .filter(([, entry]) => entry !== undefined)
      .map(([key, entry]) => [key, parse(entry, `${path}.${key}`)]),
  );

const list = <T>(value: unknown, path: string, parse: (entry: unknown, path: string) => T): T[] =>
  array(value, path).map((entry, i) => parse(entry, `${path}[${i}]`));

const fieldValue = (value: unknown, path: string): FieldValue => {
  if (typeof value === "string" || typeof value === "boolean") return value;
  return number(value, path);
};

const plotStyle = (value: unknown, path: string): PlotStyle => {
  const { color, colors, width, dash, hidden } = object(value, path);
  return {
    ...(color === undefined ? {} : { color: string(color, `${path}.color`) }),
    ...(colors === undefined ? {} : { colors: list(colors, `${path}.colors`, string) }),
    ...(width === undefined ? {} : { width: number(width, `${path}.width`) }),
    ...(dash === undefined
      ? {}
      : { dash: oneOf(dash, ["solid", "dashed", "dotted"] as const, `${path}.dash`) }),
    ...(hidden === undefined ? {} : { hidden: boolean(hidden, `${path}.hidden`) }),
  };
};

const indicator = (value: unknown, path: string): IndicatorState => {
  const source = object(value, path);
  const { timeframe } = source;
  if (timeframe !== null && !isTimeframe(timeframe))
    throw new StateError(`${path}.timeframe`, "a timeframe or null");
  return {
    id: string(source.id, `${path}.id`),
    type: string(source.type, `${path}.type`),
    params: record(source.params, `${path}.params`, fieldValue),
    styles: record(source.styles, `${path}.styles`, plotStyle),
    visible: boolean(source.visible, `${path}.visible`),
    pane: oneOf(source.pane, ["main", "own"] as const, `${path}.pane`),
    timeframe,
  };
};

const drawing = (value: unknown, path: string): Drawing => {
  const source = object(value, path);
  return {
    id: string(source.id, `${path}.id`),
    type: string(source.type, `${path}.type`),
    pane: string(source.pane, `${path}.pane`),
    points: list(source.points, `${path}.points`, (entry, at) => {
      const point = object(entry, at);
      return { time: number(point.time, `${at}.time`), price: number(point.price, `${at}.price`) };
    }),
    style: record(source.style, `${path}.style`, fieldValue),
    locked: boolean(source.locked, `${path}.locked`),
    hidden: boolean(source.hidden, `${path}.hidden`),
  };
};

export const SCALE_MODES: readonly ScaleMode[] = ["linear", "log", "percent", "indexed"];

/**
 * Checks a saved state from storage or a file. Throws `StateError` when it is not one. Indicator,
 * drawing and chart types that are not registered are kept, so a missing plugin loses nothing.
 */
export const parseChartState = (value: unknown, path = "state"): ChartState => {
  const source = object(value, path);
  if (source.version !== 1) throw new StateError(`${path}.version`, "1");
  if (!isTimeframe(source.timeframe)) throw new StateError(`${path}.timeframe`, "a timeframe");
  const colors = record(source.colors, `${path}.colors`, string);
  return {
    version: 1,
    symbol: string(source.symbol, `${path}.symbol`),
    timeframe: source.timeframe,
    chartType: string(source.chartType, `${path}.chartType`),
    chartTypeOptions: record(source.chartTypeOptions, `${path}.chartTypeOptions`, (entry, at) =>
      record(entry, at, fieldValue),
    ),
    scaleMode: oneOf(source.scaleMode, SCALE_MODES, `${path}.scaleMode`),
    colors: Object.fromEntries(
      THEME_TOKENS.filter((token) => token in colors).map((token) => [token, colors[token]]),
    ),
    barSpacing: positive(source.barSpacing, `${path}.barSpacing`),
    // Version 0.1.0 could save a weight a little below 0.
    paneWeights: record(source.paneWeights, `${path}.paneWeights`, (entry, at) =>
      Math.max(0, number(entry, at)),
    ),
    indicators: record(source.indicators, `${path}.indicators`, (entry, at) =>
      list(entry, at, indicator),
    ),
    drawings: record(source.drawings, `${path}.drawings`, (entry, at) => list(entry, at, drawing)),
  };
};
