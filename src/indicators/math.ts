import type { Bar } from "../types";
import type { Values } from "./types";

/** `size` empty slots. `NaN` leaves a gap in a plot. */
export const gaps = (size: number): Float64Array => new Float64Array(size).fill(NaN);

type Combine = "sum" | "max" | "min";

/** One function with a switch, because calls through a function argument are several times slower. */
const combine = (how: Combine, a: number, b: number): number => {
  if (how === "sum") return a + b;
  // `a !== a` keeps a NaN that a comparison would drop.
  return (how === "max" ? a > b : a < b) || a !== a ? a : b;
};

/**
 * Combines each run of `length` values in linear time. Values are cut into blocks of `length`, so a
 * window is the end of one block plus the start of the next. Nothing is ever subtracted: sums do
 * not drift, and a NaN only affects the windows that contain it.
 */
const sliding = (values: Values, length: number, how: Combine): Float64Array => {
  const size = values.length;
  const result = gaps(size);
  /** Each value combined with the rest of its block. */
  const ends = new Float64Array(size + 1);
  for (let i = size - 1; i >= 0; i--) {
    ends[i] = i % length === length - 1 ? values[i]! : combine(how, values[i]!, ends[i + 1]!);
  }
  let start = 0;
  for (let i = 0; i < size; i++) {
    start = i % length === 0 ? values[i]! : combine(how, start, values[i]!);
    if (i % length === length - 1) result[i] = start;
    else if (i >= length) result[i] = combine(how, ends[i - length + 1]!, start);
  }
  return result;
};

/** Simple moving average. */
export const sma = (values: Values, length: number): Float64Array =>
  sliding(values, length, "sum").map((sum) => sum / length);

/** Highest of the last `length` values, the current one included. */
export const highest = (values: Values, length: number): Float64Array =>
  sliding(values, length, "max");

/** Lowest of the last `length` values, the current one included. */
export const lowest = (values: Values, length: number): Float64Array =>
  sliding(values, length, "min");

/**
 * Population standard deviation of the last `length` values. Uses the same blocks as `sliding`.
 * Every window ending in a block contains the block's first value, so squares are taken of the
 * distance to it. Squares of the prices themselves would drown small deviations in rounding, and
 * could leave a flat window with a variance just below zero.
 */
export const stdev = (values: Values, length: number): Float64Array => {
  const size = values.length;
  const result = gaps(size);
  const endSums = new Float64Array(length + 1);
  const endSquares = new Float64Array(length + 1);
  for (let block = 0; block < size; block += length) {
    const origin = values[block]!;
    if (block > 0) {
      for (let slot = length - 1; slot > 0; slot--) {
        const distance = values[block - length + slot]! - origin;
        endSums[slot] = endSums[slot + 1]! + distance;
        endSquares[slot] = endSquares[slot + 1]! + distance * distance;
      }
    }
    let sum = 0;
    let squares = 0;
    for (let i = block; i < Math.min(block + length, size); i++) {
      const distance = values[i]! - origin;
      sum += distance;
      squares += distance * distance;
      if (i < length - 1) continue;
      const slot = i - block + 1;
      const mean = (endSums[slot]! + sum) / length;
      result[i] = Math.sqrt((endSquares[slot]! + squares) / length - mean * mean);
    }
  }
  return result;
};

/** Starts at the first finite value, seeded with the plain average of the first `length`. */
const exponential = (values: Values, length: number, alpha: number): Float64Array => {
  const size = values.length;
  const result = gaps(size);
  let first = 0;
  while (first < size && Number.isNaN(values[first])) first++;
  const seeded = first + length;
  if (seeded > size) return result;
  let average = 0;
  for (let i = first; i < seeded; i++) average += values[i]! / length;
  result[seeded - 1] = average;
  for (let i = seeded; i < size; i++) {
    average += alpha * (values[i]! - average);
    result[i] = average;
  }
  return result;
};

/** Exponential moving average. NaN is allowed at the start of `values` only. */
export const ema = (values: Values, length: number): Float64Array =>
  exponential(values, length, 2 / (length + 1));

/** Wilder's moving average, used by RSI and ATR. NaN is allowed at the start of `values` only. */
export const rma = (values: Values, length: number): Float64Array =>
  exponential(values, length, 1 / length);

/** The bar's range, stretched to the previous close when price gapped. */
export const trueRange = (bars: readonly Bar[]): Float64Array => {
  const result = new Float64Array(bars.length);
  bars.forEach(({ high, low }, i) => {
    const previous = bars[i - 1]?.close ?? low;
    result[i] = Math.max(high, previous) - Math.min(low, previous);
  });
  return result;
};
