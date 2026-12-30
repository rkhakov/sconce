import { zoneOffset } from "../src/data/timezone";
import type { Bar, BarInput, BarsPage, BarsRequest, Datafeed, Timeframe } from "../src/types";

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
/** A Monday. */
export const START = Date.UTC(2025, 0, 6);

/** Hourly bars unless `step` says otherwise. The close rises by 1 per bar, starting at 100. */
export const makeBars = (count: number, start = START, step = HOUR): Bar[] =>
  Array.from({ length: count }, (_, i) => {
    const close = 100 + i;
    return {
      time: start + i * step,
      open: close - 0.5,
      high: close + 1,
      low: close - 1,
      close,
      volume: 10 + (i % 7),
    };
  });

export interface Request extends BarsRequest {
  resolve(page: BarsPage): void;
  reject(cause: unknown): void;
}

/** A feed whose answers the test gives by hand. */
export class ManualFeed implements Datafeed {
  readonly requests: Request[] = [];
  readonly subscriptions: { symbol: string; timeframe: Timeframe; active: boolean }[] = [];
  #push: ((bar: BarInput) => void) | null = null;

  getBars(request: BarsRequest): Promise<BarsPage> {
    return new Promise((resolve, reject) => this.requests.push({ ...request, resolve, reject }));
  }

  subscribe(request: { symbol: string; timeframe: Timeframe }, onBar: (bar: BarInput) => void) {
    const subscription = { ...request, active: true };
    this.subscriptions.push(subscription);
    this.#push = onBar;
    return () => void (subscription.active = false);
  }

  push(bar: BarInput): void {
    this.#push?.(bar);
  }
}

/** Lets everything that waits for an answered promise run. */
export const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

/** What a calendar and a clock in `zone` show at `time`. Months are 1 to 12 and Sunday is 0. */
export const localParts = (time: number, zone: string) => {
  const wall = new Date(time + zoneOffset(time, zone));
  return {
    year: wall.getUTCFullYear(),
    month: wall.getUTCMonth() + 1,
    day: wall.getUTCDate(),
    hour: wall.getUTCHours(),
    minute: wall.getUTCMinutes(),
    second: wall.getUTCSeconds(),
    weekday: wall.getUTCDay(),
  };
};
