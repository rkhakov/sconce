import { describe, expect, it, vi } from "vitest";
import { Market, type BarsChange, type MarketStatus } from "../src/data/market";
import type { Datafeed, PriceFormat, SymbolInfo } from "../src/types";
import { HOUR, makeBars, ManualFeed, settled, START } from "./helpers";

const listen = (tickInterval = 0) => {
  const log = {
    changes: [] as BarsChange[],
    statuses: [] as MarketStatus[],
    infos: [] as SymbolInfo[],
    errors: [] as string[],
  };
  const market = new Market({
    bars: (change) => log.changes.push(change),
    tickInterval: () => tickInterval,
    status: (status) => log.statuses.push(status),
    info: (info) => log.infos.push(info),
    error: (error) => log.errors.push(error.message),
  });
  return { market, log };
};

const bars = makeBars(30);
const times = (market: Market) => market.bars.map(({ time }) => (time - START) / HOUR);

describe("loading from a feed", () => {
  it("ignores answers for a market the chart has left", async () => {
    const { market, log } = listen();
    const feed = new ManualFeed();
    market.open(feed, "BTC", "1h");
    market.open(feed, "ETH", "1h");
    const [btc, eth] = feed.requests;
    expect(btc!.signal.aborted).toBe(true);
    eth!.resolve({ bars: bars.slice(20), hasMore: false });
    await settled();
    btc!.resolve({ bars: [{ ...bars[0]!, open: NaN }, ...bars], hasMore: true });
    await settled();
    expect(market.bars).toHaveLength(10);
    expect(log.errors).toEqual([]);
    expect(feed.subscriptions.map(({ symbol }) => symbol)).toEqual(["ETH"]);
  });

  it("reports a rejected first page as its status and can start over", async () => {
    const { market, log } = listen();
    const feed = new ManualFeed();
    market.open(feed, "BTC", "1h");
    feed.requests[0]!.reject("offline");
    await settled();
    expect(log.statuses.at(-1)).toEqual({ kind: "error", error: new Error("offline") });
    market.open(feed, "BTC", "1h");
    feed.requests[1]!.resolve({ bars, hasMore: false });
    await settled();
    expect(market.status.kind).toBe("ready");
  });

  it("survives a feed that throws instead of rejecting", async () => {
    const { market, log } = listen();
    const boom = () => {
      throw new Error("boom");
    };
    market.open({ getBars: boom, resolveSymbol: boom }, "BTC", "1h");
    await settled();
    expect(market.status.kind).toBe("error");
    expect(log.errors).toEqual(["boom"]);

    const page = async () => ({ bars, hasMore: false });
    market.open({ getBars: page, subscribe: boom }, "BTC", "1h");
    await settled();
    expect(market.bars).toHaveLength(30);
    expect(log.errors).toEqual(["boom", "boom"]);
  });

  it("subscribes once and stops when the market changes or closes", async () => {
    const { market } = listen();
    const feed = new ManualFeed();
    market.open(feed, "BTC", "1h");
    feed.requests[0]!.resolve({ bars: bars.slice(10), hasMore: true });
    await settled();
    void market.loadOlder();
    feed.requests[1]!.resolve({ bars: bars.slice(0, 10), hasMore: false });
    await settled();
    expect(feed.subscriptions).toHaveLength(1);
    market.open(feed, "ETH", "1h");
    expect(feed.subscriptions[0]!.active).toBe(false);
    feed.requests[2]!.resolve({ bars, hasMore: false });
    await settled();
    market.close();
    expect(feed.subscriptions.map(({ active }) => active)).toEqual([false, false]);
  });

  it("does not subscribe when a listener moves on as soon as the bars arrive", async () => {
    const feed = new ManualFeed();
    const market: Market = new Market({
      bars: () => {
        if (market.bars.length) market.close();
      },
      tickInterval: () => 0,
      status: () => {},
      info: () => {},
      error: () => {},
    });
    market.open(feed, "BTC", "1h");
    feed.requests[0]!.resolve({ bars, hasMore: true });
    await settled();
    expect(feed.subscriptions).toEqual([]);
  });

  it("stops a feed that moved a listener on while it was still subscribing", async () => {
    const { market } = listen();
    const stop = vi.fn();
    const feed: Datafeed = {
      getBars: async () => ({ bars, hasMore: false }),
      subscribe: () => {
        market.close();
        return stop;
      },
    };
    market.open(feed, "BTC", "1h");
    await settled();
    expect(stop).toHaveBeenCalledOnce();
  });

  it.each([
    [
      "gone",
      () => () => {
        throw new Error("gone");
      },
    ],
    // An async one: its promise cannot be called.
    ["is not a function", () => Promise.resolve(() => {}) as never],
  ])("leaves a feed behind that cannot be stopped (%s) and says so", async (message, subscribe) => {
    const { market, log } = listen();
    const feed: Datafeed = { getBars: async () => ({ bars, hasMore: false }), subscribe };
    market.open(feed, "BTC", "1h");
    await settled();
    market.open(new ManualFeed(), "ETH", "1h");
    expect(market.bars).toEqual([]);
    expect(market.status.kind).toBe("loading");
    market.close();
    expect(log.errors).toEqual([expect.stringContaining(message)]);
  });

  it("reports a feed that cannot be stopped after it moved a listener on", async () => {
    const { market, log } = listen();
    const feed: Datafeed = {
      getBars: async () => ({ bars, hasMore: false }),
      subscribe: () => {
        market.close();
        return () => {
          throw new Error("gone");
        };
      },
    };
    market.open(feed, "BTC", "1h");
    await settled();
    expect(log.errors).toEqual(["gone"]);
  });

  it.each([
    ["NYSE", { timezone: "NYSE" }],
    ["price format", { priceFormat: { precision: 2, minMove: 0 } }],
    ["price format", { priceFormat: { precision: 2 } as PriceFormat }],
    ["price format", { priceFormat: { precision: -1, minMove: 0.01 } }],
  ])(
    "refuses a symbol description with a wrong zone or price step (%s) and goes on without it",
    async (name, info) => {
      const { market, log } = listen();
      const feed: Datafeed = {
        getBars: async () => ({ bars, hasMore: false }),
        resolveSymbol: async (symbol) => ({ symbol, ...info }),
      };
      market.open(feed, "BTC", "1h");
      await settled();
      expect(log.infos).toEqual([]);
      expect(log.errors).toEqual([expect.stringContaining(name)]);
      expect(market.status.kind).toBe("ready");
    },
  );

  it("drops updates that arrive after the market was closed", async () => {
    const { market } = listen();
    const feed = new ManualFeed();
    market.open(feed, "BTC", "1h");
    feed.requests[0]!.resolve({ bars: bars.slice(0, 10), hasMore: false });
    await settled();
    market.close();
    feed.push(bars[10]!);
    expect(market.bars).toHaveLength(10);
  });
});

describe("loading older bars", () => {
  const opened = async (first = bars.slice(20), hasMore = true) => {
    const { market, log } = listen();
    const feed = new ManualFeed();
    market.open(feed, "BTC", "1h");
    feed.requests[0]!.resolve({ bars: first, hasMore });
    await settled();
    return { market, log, feed };
  };

  it("asks for one page at a time, before the first bar", async () => {
    const { market, feed } = await opened();
    void market.loadOlder();
    void market.loadOlder();
    expect(feed.requests).toHaveLength(2);
    expect(feed.requests[1]!.before).toBe(bars[20]!.time);
    feed.requests[1]!.resolve({ bars: bars.slice(10, 20), hasMore: true });
    await settled();
    expect(market.bars).toHaveLength(20);
    void market.loadOlder();
    expect(feed.requests[2]!.before).toBe(bars[10]!.time);
  });

  it("puts a page in order and leaves out bars it already has", async () => {
    const { market } = await opened(bars.slice(20).reverse());
    expect(times(market)).toEqual([20, 21, 22, 23, 24, 25, 26, 27, 28, 29]);
    const overlapping = await opened();
    void overlapping.market.loadOlder();
    overlapping.feed.requests[1]!.resolve({ bars: bars.slice(15, 25), hasMore: true });
    await settled();
    expect(times(overlapping.market)).toEqual(Array.from({ length: 15 }, (_, i) => i + 15));
  });

  it.each([
    ["the feed says there is no more", { bars: bars.slice(10, 20), hasMore: false }],
    ["a page comes back empty", { bars: [], hasMore: true }],
    ["a page holds nothing older", { bars: bars.slice(20), hasMore: true }],
  ])("stops when %s", async (_, page) => {
    const { market, feed } = await opened();
    void market.loadOlder();
    feed.requests[1]!.resolve(page);
    await settled();
    expect(market.hasOlder).toBe(false);
    void market.loadOlder();
    expect(feed.requests).toHaveLength(2);
  });

  it("reports a failed page once and keeps the bars", async () => {
    const { market, log, feed } = await opened();
    void market.loadOlder();
    feed.requests[1]!.reject(new Error("rate limit"));
    await settled();
    void market.loadOlder();
    expect(feed.requests).toHaveLength(2);
    expect(log.errors).toEqual(["rate limit"]);
    expect(market.status.kind).toBe("ready");
    expect(market.bars).toHaveLength(10);
  });

  it("drops the page when the host replaces the bars meanwhile", async () => {
    const { market, feed } = await opened();
    void market.loadOlder();
    market.set(bars.slice(0, 5));
    feed.requests[1]!.resolve({ bars: bars.slice(10, 20), hasMore: true });
    await settled();
    expect(times(market)).toEqual([0, 1, 2, 3, 4]);
    expect(feed.subscriptions[0]!.active).toBe(false);
  });

  it("keeps live bars that arrive while a page is loading", async () => {
    const { market, feed } = await opened(bars.slice(10, 20));
    void market.loadOlder();
    feed.push(bars[20]!);
    feed.requests[1]!.resolve({ bars: bars.slice(0, 10), hasMore: false });
    await settled();
    expect(times(market)).toEqual(Array.from({ length: 21 }, (_, i) => i));
  });
});

describe("live bars", () => {
  it("replace a known bar, also an older one, or are added at the end", () => {
    const { market } = listen();
    market.set(bars.slice(0, 10));
    market.update({ ...bars[3]!, close: 1 });
    market.update({ ...bars[9]!, close: 2 });
    market.update(bars[10]!);
    expect(market.bars[3]!.close).toBe(1);
    expect(market.bars[9]!.close).toBe(2);
    expect(market.bars).toHaveLength(11);
  });

  it("are ignored between known bars and before the first", () => {
    const { market } = listen();
    market.set(bars.slice(5, 10));
    market.update({ ...bars[6]!, time: bars[6]!.time + 1 });
    market.update(bars[0]!);
    expect(times(market)).toEqual([5, 6, 7, 8, 9]);
  });

  it("are refused with invalid prices", () => {
    const { market, log } = listen();
    market.set(bars.slice(0, 2));
    market.update({ ...bars[1]!, close: NaN });
    expect(market.bars[1]!.close).toBe(bars[1]!.close);
    expect(log.errors).toEqual(["Ignored 1 bars with invalid values"]);
  });
});

describe("live updates on a chart that is slow to redraw", () => {
  const tick = (market: Market, close: number) => market.update({ ...bars[9]!, close });

  it("are merged, and the last one always gets through", () => {
    vi.useFakeTimers();
    const { market, log } = listen(100);
    market.set(bars.slice(0, 10));
    log.changes.length = 0;
    for (let close = 1; close <= 35; close += 1) {
      tick(market, close);
      expect(market.bars[9]!.close).toBe(close);
      vi.advanceTimersByTime(10);
    }
    expect(log.changes).toHaveLength(4);
    const { version } = market;
    vi.runAllTimers();
    expect(log.changes).toHaveLength(5);
    expect(market.version).toBe(version + 1);
    vi.useRealTimers();
  });

  it("do not hold back a new bar and do not outlive the market", () => {
    vi.useFakeTimers();
    const { market, log } = listen(100);
    market.set(bars.slice(0, 10));
    tick(market, 1);
    tick(market, 2);
    market.update(bars[10]!);
    expect(log.changes.at(-1)).toEqual({ kind: "extend", prepended: 0 });
    tick(market, 3);
    market.close();
    const { length } = log.changes;
    vi.runAllTimers();
    expect(log.changes).toHaveLength(length);
    vi.useRealTimers();
  });
});

describe("symbol details", () => {
  it("arrive only for the symbol on screen", async () => {
    const { market, log } = listen();
    const waiting: ((info: SymbolInfo) => void)[] = [];
    const feed: Datafeed = {
      getBars: async () => ({ bars, hasMore: false }),
      resolveSymbol: () => new Promise((resolve) => waiting.push(resolve)),
    };
    market.open(feed, "BTC", "1h");
    market.open(feed, "ETH", "1h");
    waiting[1]!({ symbol: "ETH" });
    waiting[0]!({ symbol: "BTC" });
    await settled();
    expect(log.infos).toEqual([{ symbol: "ETH" }]);
  });
});
