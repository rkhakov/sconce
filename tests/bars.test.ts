import { describe, expect, test } from "vitest";
import { normalizeBars } from "../src/data/bars";
import type { BarInput } from "../src/types";

const bar = (time: number, close = 1): BarInput => ({
  time,
  open: 1,
  high: 2,
  low: 0.5,
  close,
  volume: 3,
});
const times = (input: readonly BarInput[]): number[] =>
  normalizeBars(input).bars.map(({ time }) => time);

describe("bars from the host", () => {
  test("good bars pass unchanged, in a copy the host cannot reach", () => {
    const input = [bar(1), bar(2)];
    const { bars, dropped } = normalizeBars(input);
    expect(bars).toEqual([bar(1), bar(2)]);
    expect(dropped).toBe(0);
    input[0]!.close = 99;
    input.push(bar(3));
    expect(bars).toEqual([bar(1), bar(2)]);
  });

  test("bars out of order are sorted and the host's array keeps its order", () => {
    const input = [bar(3), bar(1), bar(2)];
    expect(times(input)).toEqual([1, 2, 3]);
    expect(input.map(({ time }) => time)).toEqual([3, 1, 2]);
  });

  test("of bars with the same time the last one wins", () => {
    const { bars, dropped } = normalizeBars([bar(1, 10), bar(2, 20), bar(1, 11), bar(2, 21)]);
    expect(bars).toEqual([bar(1, 11), bar(2, 21)]);
    expect(dropped).toBe(0);
    expect(times([bar(1), bar(1), bar(2)])).toEqual([1, 2]);
  });

  test("a bar with a time or price that is not a finite number is dropped and counted", () => {
    const broken = (["time", "open", "high", "low", "close"] as const).flatMap((key) =>
      [NaN, Infinity, null, undefined, "5"].map((value) => ({ ...bar(5), [key]: value })),
    ) as BarInput[];
    expect(normalizeBars([bar(1), ...broken, bar(9)])).toEqual({
      bars: [bar(1), bar(9)],
      dropped: broken.length,
    });
  });

  test("a missing or unusable volume becomes 0 and does not cost the bar", () => {
    const { volume, ...without } = bar(1);
    const input = [without, { ...bar(2), volume: NaN }, { ...bar(3), volume: null }];
    const { bars, dropped } = normalizeBars(input as BarInput[]);
    expect(bars.map((entry) => entry.volume)).toEqual([0, 0, 0]);
    expect(dropped).toBe(0);
  });
});
