import { describe, expect, it } from "vitest";
import {
  indexOfAnchor,
  indexOfTime,
  lastAtOrBefore,
  logicalOfTime,
  timeOfAnchor,
  timeOfIndex,
  timeOfLogical,
} from "../src/data/time-index";
import { DAY, HOUR, makeBars, START } from "./helpers";

/** Two sessions of 5 hours with a night between them. */
const sessions = [...makeBars(5), ...makeBars(5, START + DAY)];

describe("finding bars by time", () => {
  it("finds the bar that holds a time", () => {
    expect(lastAtOrBefore(sessions, START - 1)).toBe(-1);
    expect(lastAtOrBefore([], START)).toBe(-1);
    expect(indexOfTime(sessions, "1h", START + 2 * HOUR + 1, "UTC")).toBe(2);
    expect(indexOfTime(sessions, "1h", START + 12 * HOUR, "UTC")).toBe(4);
    expect(indexOfTime(sessions, "1h", START + DAY, "UTC")).toBe(5);
  });

  it("finds the first bar of a day by the midnight at which the day opens", () => {
    // A trading day of 5 hours from 9 on, looked up by the time of its daily bar.
    const mornings = [...makeBars(5, START + 9 * HOUR), ...makeBars(5, START + DAY + 9 * HOUR)];
    expect(indexOfAnchor(mornings, "1h", START + DAY, "UTC")).toBe(5);
    expect(indexOfAnchor(mornings, "1h", START + DAY + 9.5 * HOUR, "UTC")).toBe(5);
    expect(indexOfAnchor(mornings, "1h", START + 13.5 * HOUR, "UTC")).toBe(4);
    expect(indexOfAnchor(mornings, "1h", START + 9 * HOUR, "UTC")).toBe(0);
    expect(indexOfAnchor(mornings, "1h", START + DAY + 20 * HOUR, "UTC")).toBe(16);
  });

  it("puts an anchor before the first bar as far back as its bar will be once it is loaded", () => {
    // 40 weeks of 5 days with 7 hours each.
    const all = Array.from({ length: 40 * 7 }, (_, day) => START + day * DAY + 9 * HOUR)
      .filter((_, day) => day % 7 < 5)
      .flatMap((opens) => makeBars(7, opens));
    const loaded = all.slice(-700);
    const missing = all.length - loaded.length;
    const estimate = indexOfAnchor(loaded, "1h", all[0]!.time, "UTC");
    expect(Math.abs(estimate + missing)).toBeLessThan(missing * 0.02);
    for (const index of [-1, -2, -300])
      expect(indexOfAnchor(loaded, "1h", timeOfAnchor(loaded, "1h", index, "UTC"), "UTC")).toBe(
        index,
      );
    // A market that never closes needs no estimate.
    expect(indexOfAnchor(makeBars(700), "1h", START - 300 * HOUR, "UTC")).toBe(-300);
    expect(timeOfAnchor(makeBars(700), "1h", -300, "UTC")).toBe(START - 300 * HOUR);
  });

  it("keeps counting in whole bars past both ends", () => {
    expect(indexOfTime(sessions, "1h", START - 90 * 60_000, "UTC")).toBe(-2);
    expect(indexOfTime(sessions, "1h", START + DAY + 7 * HOUR, "UTC")).toBe(12);
    expect(timeOfIndex(sessions, "1h", -3, "UTC")).toBe(START - 3 * HOUR);
    expect(timeOfIndex(sessions, "1h", 12, "UTC")).toBe(START + DAY + 7 * HOUR);
  });

  it("knows no time at any position without a bar", () => {
    expect(timeOfIndex([], "1h", 3, "UTC")).toBeNaN();
    expect(timeOfAnchor([], "1h", -3, "UTC")).toBeNaN();
  });

  it("goes from a position to a time and back, also across gaps and past the ends", () => {
    for (const logical of [-7.25, -0.5, 0, 0.5, 4.5, 4.99, 5, 9, 9.75, 31.5])
      expect(
        logicalOfTime(sessions, "1h", timeOfLogical(sessions, "1h", logical, "UTC"), "UTC"),
      ).toBeCloseTo(logical, 9);
  });

  it("follows the calendar on monthly bars", () => {
    const months = [0, 1, 2].map((month) => ({
      ...makeBars(1)[0]!,
      time: Date.UTC(2025, month),
    }));
    expect(timeOfIndex(months, "1M", 5, "UTC")).toBe(Date.UTC(2025, 5));
    expect(timeOfIndex(months, "1M", -2, "UTC")).toBe(Date.UTC(2024, 10));
    expect(indexOfTime(months, "1M", Date.UTC(2025, 6, 31), "UTC")).toBe(6);
  });
});
