import { expect, it } from "vitest";
import { useBrowser } from "./setup";

const open = useBrowser();

/** Limits are several times what a laptop needs, to stay quiet on a busy build machine. */
it.each([
  { count: 50_000, pan: 40, all: 80 },
  { count: 100_000, pan: 40, all: 120 },
])("$count bars with five indicators stay fast", async ({ count, ...limits }) => {
  const page = await open({ deviceScaleFactor: 2 });
  const result = await page.evaluate((total) => {
    const data = window.demoBars("BTCUSDT", "1m", total, Date.UTC(2026, 5, 10));
    const median = (step: (i: number) => void) => {
      const times = Array.from({ length: 40 }, (_, i) => {
        const start = performance.now();
        step(i);
        window.subject.flush();
        return performance.now() - start;
      });
      return Number(times.sort((a, b) => a - b)[20]!.toFixed(1));
    };
    const start = performance.now();
    const chart = window.mount({
      timeframe: "1m",
      data,
      indicators: ["volume", "ema", "bollinger", "rsi", "macd"],
    });
    const open = Math.round(performance.now() - start);
    const pan = median((i) => chart.scrollTo(data[total - 2000 - i * 7]!.time));
    const all = median((i) =>
      chart.setVisibleRange({ from: data[i * 3]!.time, to: data[total - 1 - i * 3]!.time }),
    );
    return { open, pan, all };
  }, count);
  console.log(`${count} bars, milliseconds:`, JSON.stringify(result));
  expect(result.pan).toBeLessThan(limits.pan);
  expect(result.all).toBeLessThan(limits.all);
});

it.each([1_000, 100_000])(
  "20 ticks a second leave time for the user on %d bars with eight indicators",
  async (count) => {
    const page = await open({ deviceScaleFactor: 2 });
    await page.evaluate((total) => {
      window.mount({
        timeframe: "1m",
        data: window.demoBars("BTCUSDT", "1m", total, Date.UTC(2026, 5, 10)),
        indicators: ["volume", "ema", "bollinger", "rsi", "macd", "ichimoku", "stochastic", "vwap"],
      });
    }, count);
    const session = await page.context().newCDPSession(page);
    await session.send("Performance.enable");
    const busy = async () => {
      const { metrics } = await session.send("Performance.getMetrics");
      return metrics.find(({ name }) => name === "TaskDuration")!.value;
    };
    const share = async (view: "newest" | "all") => {
      await page.evaluate(
        (all) => (all ? window.subject.fit() : window.subject.scrollToEnd()),
        view === "all",
      );
      const before = await busy();
      const shown = await page.evaluate(async () => {
        const chart = window.subject;
        const last = chart.bars.at(-1)!;
        let updates = 0;
        const off = chart.on("barsChange", () => (updates += 1));
        for (let i = 1; i <= 40; i += 1) {
          chart.updateBar({ ...last, close: last.close + i });
          await new Promise((done) => setTimeout(done, 50));
        }
        off();
        return updates;
      });
      return { busy: Number((((await busy()) - before) / 2).toFixed(2)), updates: shown };
    };
    const result = { newest: await share("newest"), all: await share("all") };
    console.log(`${count} bars, share of time and updates of 40 ticks:`, JSON.stringify(result));
    expect(result.newest.busy).toBeLessThan(0.6);
    expect(result.all.busy).toBeLessThan(0.8);
    // Merged on a slow machine, but never held back for long.
    expect(result.newest.updates).toBeGreaterThan(1);
  },
);
