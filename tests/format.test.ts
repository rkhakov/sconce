import { describe, expect, test } from "vitest";
import {
  formatCompact,
  formatCrosshairTime,
  formatPrice,
  inferPriceFormat,
} from "../src/view/format";
import type { Bar } from "../src/types";

const barsOf = (...prices: number[]): Bar[] =>
  prices.map((price, time) => ({
    time,
    open: price,
    high: price,
    low: price,
    close: price,
    volume: 0,
  }));
const precision = (...prices: number[]): number => inferPriceFormat(barsOf(...prices)).precision;

describe("price format", () => {
  test("prices show as many decimals as the data uses", () => {
    expect(precision(1.0823, 1.08235, 1.08)).toBe(5);
    expect(precision(0.00001234)).toBe(8);
    expect(precision(151.234, 151.2)).toBe(3);
  });

  test("the smallest step matches the last decimal", () => {
    expect(inferPriceFormat(barsOf(1.08235))).toEqual({ precision: 5, minMove: 0.00001 });
    expect(inferPriceFormat(barsOf(64000, 65000))).toEqual({ precision: 0, minMove: 1 });
  });

  test("ordinary prices have at least two decimals", () => {
    expect(precision(259, 260.5)).toBe(2);
    expect(precision(12, 13)).toBe(2);
    expect(precision()).toBe(2);
  });

  test("whole prices above 1000 have none, unless a single one has a fraction", () => {
    expect(precision(64000, 65250)).toBe(0);
    expect(precision(64000, 65250.5)).toBe(2);
    expect(precision(950, 1200)).toBe(2);
  });

  test("floating point noise is not mistaken for decimals", () => {
    expect(precision(259.1500000001, 0.1 + 0.2 + 259)).toBe(2);
    // Prices stored in single precision, as many feeds send them.
    expect(precision(...[259.15, 104250.12, 37.4].map(Math.fround))).toBe(2);
    expect(precision(Math.fround(1.08235))).toBe(5);
  });

  test("prices that were never rounded show eight digits, however small they are", () => {
    expect(precision(0.1234567891234)).toBe(8);
    expect(precision(64123.123456789)).toBe(3);
    expect(precision(0.000012345678912)).toBe(12);
    expect(precision(0.00000012)).toBe(8);
  });

  test("only recent prices count, not the old ones of a stock that has split since", () => {
    const old = barsOf(0.12345);
    const recent = barsOf(...Array.from({ length: 1000 }, (_, index) => 200 + index / 100));
    expect(inferPriceFormat([...old, ...recent]).precision).toBe(2);
  });

  test("a price is written with the separators of the locale", () => {
    expect(formatPrice(1234567.5, 2, "en-US")).toBe("1,234,567.50");
    expect(formatPrice(1234567.5, 2, "de-DE")).toBe("1.234.567,50");
    expect(formatPrice(64000.4, 0, "en-US")).toBe("64,000");
  });

  test("negative prices keep their sign and zero never has one", () => {
    expect(formatPrice(-37.63, 2, "en-US")).toBe("-37.63");
    expect(formatPrice(-0.001, 2, "en-US")).toBe("0.00");
  });
});

describe("volume", () => {
  test("large numbers are shortened to three digits and a magnitude", () => {
    expect(formatCompact(1_200_000, "en-US")).toBe("1.2M");
    expect(formatCompact(12_500_000, "en-US")).toBe("12.5M");
    expect(formatCompact(3_456, "en-US")).toBe("3.46K");
    expect(formatCompact(950, "en-US")).toBe("950");
    expect(formatCompact(0.0125, "en-US")).toBe("0.0125");
  });

  test("a locale without a short form for thousands shows them in full, not rounded", () => {
    expect(formatCompact(1_234, "de-DE")).toBe("1234");
    expect(formatCompact(123_456, "de-DE")).toBe("123.456");
    expect(formatCompact(12_345_678, "de-DE")).toBe("12,3\u00a0Mio.");
  });
});

describe("crosshair time", () => {
  const time = Date.UTC(2025, 0, 14, 20, 30, 15);
  const show = (timeframe: Parameters<typeof formatCrosshairTime>[1], zone = "UTC"): string =>
    formatCrosshairTime(time, timeframe, zone, "en-GB").replaceAll(",", "");

  test("an intraday time has a date and a 24 hour clock, in the chart's zone", () => {
    expect(show("15m")).toBe("Tue 14 Jan 2025 20:30");
    expect(show("4h", "America/New_York")).toBe("Tue 14 Jan 2025 15:30");
    expect(show("15m", "Asia/Kolkata")).toBe("Wed 15 Jan 2025 02:00");
  });

  test("midnight is 00:00", () => {
    const midnight = Date.UTC(2025, 0, 14);
    expect(formatCrosshairTime(midnight, "1h", "UTC", "en-US")).toMatch(/00:00$/);
  });

  test("seconds appear on second timeframes only", () => {
    expect(show("5s")).toBe("Tue 14 Jan 2025 20:30:15");
    expect(show("1m")).not.toContain(":15");
  });

  test("daily and weekly bars have no clock, monthly bars no day", () => {
    expect(show("1d")).toBe("Tue 14 Jan 2025");
    expect(show("1w")).toBe("Tue 14 Jan 2025");
    expect(show("1M")).toBe("Jan 2025");
  });

  test("dates are Gregorian in every locale, as the axis is divided by Gregorian months", () => {
    expect(formatCrosshairTime(time, "1M", "UTC", "fa-IR-u-nu-latn")).toContain("2025");
    expect(formatCrosshairTime(time, "1d", "UTC", "ar-SA-u-nu-latn")).toMatch(/14.*2025/);
  });

  test("the order of day and month follows the locale", () => {
    expect(formatCrosshairTime(time, "1d", "UTC", "en-US")).toBe("Tue, Jan 14, 2025");
    expect(formatCrosshairTime(time, "1d", "UTC", "de-DE")).toBe("Di., 14. Jan. 2025");
  });
});
