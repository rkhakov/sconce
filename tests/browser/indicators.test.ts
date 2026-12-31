import { describe, expect, it } from "vitest";
import type { Shape } from "../../src/index";
import { useBrowser } from "./setup";

const open = useBrowser();
const RED = "255,0,0";
const GREEN = "0,255,0";

describe("the plots of an indicator", () => {
  // At 3000 bars several of them share a pixel.
  it.each([20, 3000])(
    "show an average that has its first value on the last of %i bars",
    async (length) => {
      const page = await open();
      const color = await page.evaluate((count) => {
        const chart = window.mount({
          data: window.makeBars(count),
          indicators: [
            { type: "sma", params: { length: count }, styles: { sma: { color: "red", width: 8 } } },
          ],
        });
        chart.fit();
        chart.flush();
        const { time } = chart.bars.at(-1)!;
        return window.color(window.view.x(time), window.view.y(100 + (count - 1) / 2));
      }, length);
      expect(color).toBe(RED);
    },
  );

  it("leave the price scale alone where a value is infinite", async () => {
    const page = await open();
    const [y, height] = await page.evaluate(() => {
      window.svechka.registerIndicator({
        type: "infinite",
        name: "Infinite",
        shortName: "Infinite",
        placement: "overlay",
        params: {},
        plots: [{ kind: "line", id: "line", label: "Line", color: "red" }],
        compute: (bars) => ({ line: bars.map(({ close }, i) => (i === 290 ? Infinity : close)) }),
      });
      const chart = window.mount({ indicators: ["infinite"] });
      return [window.view.y(chart.bars.at(-1)!.close), window.view.height];
    });
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(height!);
  });
});

it("an overlay that throws does not keep the axes from being painted", async () => {
  const page = await open();
  const corner = await page.evaluate(() => {
    window.mount();
    // A number is not a color.
    const shape = { kind: "circle", center: { x: 50, y: 50 }, radius: 5, fill: 0xff0000 };
    window.subject.setOverlay("wrong", () => [shape as unknown as Shape]);
    window.subject.flush();
    window.subject.setOptions({ colors: { background: "lime" } });
    return [window.failures.length, window.color(997, 3)];
  });
  expect(corner).toEqual([1, GREEN]);
});
