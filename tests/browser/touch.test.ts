import type { CDPSession, Page } from "playwright-core";
import { describe, expect, it } from "vitest";
import type { ChartOptions } from "../../src/index";
import { useBrowser } from "./setup";

const open = useBrowser();
const HOUR = 3_600_000;
type At = readonly [number, number];

/** A chart in a page that is longer than the screen, on a phone. */
const mount = async (options: Omit<ChartOptions, "feed"> = {}) => {
  const page = await open({
    viewport: { width: 400, height: 700 },
    hasTouch: true,
    isMobile: true,
  });
  await page.evaluate((given) => {
    document.getElementById("c")!.style.cssText = "width: 400px; height: 500px";
    document.body.style.height = "2000px";
    const chart = window.mount(given);
    chart.on("crosshair", (event) => window.log.push(event?.time ?? null));
  }, options);
  return { page, fingers: new Fingers(page, await page.context().newCDPSession(page)) };
};

class Fingers {
  constructor(
    readonly page: Page,
    readonly session: CDPSession,
  ) {}

  private send(type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel", at: readonly At[]) {
    const touchPoints = at.map(([x, y], id) => ({ x, y, id }));
    return this.session.send("Input.dispatchTouchEvent", { type, touchPoints });
  }
  down = (...at: At[]) => this.send("touchStart", at);
  move = (...at: At[]) => this.send("touchMove", at);
  up = () => this.send("touchEnd", []);
  /** What happens when the system takes the touch, as for an incoming call. */
  async cancel() {
    const heard = await this.page.evaluateHandle(() => ({
      cancel: new Promise((done) => addEventListener("pointercancel", done, { once: true })),
    }));
    await this.send("touchCancel", []);
    // Chrome may answer before the page has heard of it.
    await heard.evaluate(({ cancel }) => cancel.then(() => {}));
  }
  /** Lifts the second of two fingers. */
  upSecond = ([x, y]: At) =>
    this.session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [{ x, y, id: 1 }],
    });

  async tap(at: At) {
    await this.down(at);
    await this.up();
  }
  async drag(from: At, to: At) {
    await this.down(from);
    for (let step = 1; step <= 10; step += 1)
      await this.move([
        from[0] + ((to[0] - from[0]) * step) / 10,
        from[1] + ((to[1] - from[1]) * step) / 10,
      ]);
    await this.up();
  }
  async pinch(a: At, b: At, by: number) {
    await this.down(a);
    await this.down(a, b);
    for (let step = 1; step <= 5; step += 1)
      await this.move([a[0] - (by * step) / 5, a[1]], [b[0] + (by * step) / 5, b[1]]);
    await this.up();
  }
}

const range = (page: Page) => page.evaluate(() => window.subject.getVisibleRange()!);
const hours = ({ from, to }: { from: number; to: number }) => (to - from) / HOUR;
const scrolled = (page: Page) => page.evaluate(() => Math.round(scrollY));
const crosshair = (page: Page) => page.evaluate(() => window.log.at(-1) ?? null);

describe("on a touch screen", () => {
  it("one finger moves the chart sideways", async () => {
    const { page, fingers } = await mount();
    const before = await range(page);
    await fingers.drag([100, 200], [260, 205]);
    const moved = (before.from - (await range(page)).from) / HOUR;
    expect(moved).toBeCloseTo(20);
    expect(await scrolled(page)).toBe(0);
    expect(await crosshair(page)).toBeNull();
  });

  it("an upward swipe scrolls the page and not the chart", async () => {
    const { page, fingers } = await mount();
    const before = await range(page);
    await fingers.drag([200, 400], [200, 150]);
    await expect.poll(() => scrolled(page)).toBeGreaterThan(150);
    expect(await range(page)).toEqual(before);
  });

  it("two fingers zoom, and the one that stays goes on moving the chart", async () => {
    const { page, fingers } = await mount();
    await fingers.drag([100, 200], [300, 200]);
    const before = await range(page);
    await fingers.down([150, 200]);
    await fingers.down([150, 200], [200, 200]);
    for (let step = 1; step <= 10; step += 1)
      await fingers.move([150 - step * 5, 200], [200 + step * 5, 200]);
    const zoomed = await range(page);
    expect(hours(before) / hours(zoomed)).toBeCloseTo(3, 0);
    await fingers.upSecond([250, 200]);
    await fingers.move([180, 200]);
    const after = await range(page);
    expect(hours(after)).toBeCloseTo(hours(zoomed));
    expect(after.from).toBeLessThan(zoomed.from);
    await fingers.up();
    expect(await scrolled(page)).toBe(0);
  });

  it("holding still shows the crosshair, which then follows the finger until a tap", async () => {
    const { page, fingers } = await mount();
    const before = await range(page);
    await fingers.down([150, 200]);
    await expect.poll(() => crosshair(page)).not.toBeNull();
    const first = (await crosshair(page)) as number;
    await fingers.move([190, 260]);
    await fingers.move([230, 300]);
    expect(((await crosshair(page)) as number) - first).toBe(10 * HOUR);
    await fingers.up();
    expect(await crosshair(page)).not.toBeNull();
    expect(await range(page)).toEqual(before);
    expect(await scrolled(page)).toBe(0);
    await fingers.tap([60, 60]);
    expect(await crosshair(page)).toBeNull();
  });

  it("taps place a drawing, and so does a single stroke", async () => {
    const { page, fingers } = await mount();
    const points = () =>
      page.evaluate(() => window.subject.drawings.list.map(({ points }) => points.length));
    const pick = () => page.evaluate(() => window.subject.drawings.setTool("trendLine"));
    await pick();
    await fingers.tap([100, 150]);
    expect(await points()).toEqual([]);
    await fingers.tap([250, 280]);
    expect(await points()).toEqual([2]);
    await pick();
    await fingers.drag([150, 400], [160, 250]);
    expect(await points()).toEqual([2, 2]);
    expect(await scrolled(page)).toBe(0);
  });

  it("a drawing can be moved up and down without scrolling the page", async () => {
    const { page, fingers } = await mount();
    const y = await page.evaluate(() => {
      window.subject.drawings.add({
        type: "horizontalLine",
        points: [{ time: window.START, price: 380 }],
      });
      window.subject.flush();
      return window.view.y(380);
    });
    await fingers.drag([200, y + 6], [200, y + 106]);
    const moved = await page.evaluate(() => {
      window.subject.flush();
      return window.view.y(window.subject.drawings.list[0]!.points[0]!.price);
    });
    expect(Math.abs(moved - y - 100)).toBeLessThanOrEqual(1);
    expect(await scrolled(page)).toBe(0);
  });

  it("the price axis is scaled by dragging it", async () => {
    const { page, fingers } = await mount();
    const height = () =>
      page.evaluate(() => {
        window.subject.flush();
        return window.view.y(300) - window.view.y(310);
      });
    const before = await height();
    await fingers.drag([380, 150], [380, 300]);
    expect(await height()).toBeLessThan(before * 0.7);
    expect(await scrolled(page)).toBe(0);
  });

  it("a cancelled touch puts back the drawing it was moving", async () => {
    const { page, fingers } = await mount();
    const [y, before] = await page.evaluate(() => {
      const { drawings } = window.subject;
      drawings.add({ type: "horizontalLine", points: [{ time: window.START, price: 380 }] });
      window.subject.flush();
      return [window.view.y(380), drawings.list] as const;
    });
    const list = () => page.evaluate(() => window.subject.drawings.list);
    await fingers.down([200, y]);
    await fingers.move([200, y + 20]);
    await fingers.move([200, y + 40]);
    expect(await list()).not.toEqual(before);
    await fingers.cancel();
    await expect.poll(list).toEqual(before);
    const start = await range(page);
    await fingers.drag([100, 100], [180, 100]);
    expect((await range(page)).from).toBeLessThan(start.from);
  });

  it("two fingers zoom between the taps that place a drawing", async () => {
    const { page, fingers } = await mount();
    const state = () =>
      page.evaluate(() => {
        const { list, tool } = window.subject.drawings;
        return [list.length, tool];
      });
    await page.evaluate(() => window.subject.drawings.setTool("trendLine"));
    const [x, time] = await page.evaluate(() => {
      const { view } = window;
      return [view.x(view.timeAt(100)), view.timeAt(100)] as const;
    });
    await fingers.tap([x, 150]);
    const before = await range(page);
    await fingers.pinch([150, 200], [200, 200], 50);
    expect(hours(await range(page))).toBeLessThan(hours(before) * 0.6);
    await fingers.down([200, 300]);
    await fingers.move([210, 300]);
    await fingers.cancel();
    expect(await state()).toEqual([0, "trendLine"]);
    await fingers.tap([250, 280]);
    expect(await state()).toEqual([1, null]);
    const { points } = await page.evaluate(() => window.subject.drawings.list[0]!);
    expect(points[0]!.time).toBe(time);
  });

  it("two fingers or a cancelled touch leave no drawing of a tool with one point", async () => {
    const { page, fingers } = await mount({ crosshair: "hidden" });
    const line = () =>
      page.evaluate(() => {
        const { list, tool } = window.subject.drawings;
        return { placed: list.length, tool, shown: window.inked(20, 190, 1, 20) };
      });
    await page.evaluate(() => window.subject.drawings.setTool("horizontalLine"));
    const none = { placed: 0, tool: "horizontalLine", shown: false };
    await fingers.pinch([150, 200], [200, 200], 50);
    expect(await line()).toEqual(none);
    await fingers.down([150, 200]);
    expect(await line()).toEqual({ ...none, shown: true });
    await fingers.cancel();
    expect(await line()).toEqual(none);
  });
});

describe("the Text tool on a touch screen", () => {
  const mountText = async () => {
    const mounted = await mount();
    await mounted.page.evaluate(() => {
      window.subject.destroy();
      const { layout } = new window.ui.Workspace(document.getElementById("c")!, {
        topBar: false,
        drawingBar: false,
        legend: false,
        chart: { symbol: "BTC", timeframe: "1h", data: window.makeBars(300) },
      });
      window.subject = layout.active;
      window.subject.flush();
      window.subject.drawings.setTool("text");
    });
    const { page } = mounted;
    const state = () =>
      page.evaluate(() => {
        const { drawings, history } = window.subject;
        return {
          texts: drawings.list.map(({ style }) => style.text),
          canUndo: history.canUndo,
          editor: document.activeElement!.className === "svechka-editor",
        };
      });
    return { ...mounted, state };
  };

  it("opens the editor on a tap, and also after a slide", async () => {
    const { page, fingers, state } = await mountText();
    await fingers.tap([103, 200]);
    // The mouse events that follow a tap come a little later.
    await page.waitForTimeout(400);
    expect(await state()).toEqual({ texts: [""], canUndo: false, editor: true });
    await page.keyboard.type("exit");
    await page.keyboard.press("Enter");
    expect(await state()).toEqual({ texts: ["exit"], canUndo: true, editor: false });

    await page.evaluate(() => window.subject.drawings.setTool("text"));
    await fingers.drag([100, 300], [140, 320]);
    expect(await state()).toEqual({ texts: ["exit", ""], canUndo: true, editor: true });
    await page.keyboard.press("Escape");
    expect(await state()).toEqual({ texts: ["exit"], canUndo: true, editor: false });
  });

  it("keeps later edits apart after two fingers or a cancelled touch", async () => {
    const { page, fingers, state } = await mountText();
    await fingers.pinch([150, 200], [200, 200], 50);
    await fingers.down([150, 200]);
    await fingers.cancel();
    expect(await state()).toEqual({ texts: [], canUndo: false, editor: false });
    await page.evaluate(() => {
      const { drawings } = window.subject;
      const points = [{ time: window.START, price: 100 }];
      drawings.add({ type: "horizontalLine", points });
    });
    expect((await state()).canUndo).toBe(true);
    await fingers.tap([100, 300]);
    await page.keyboard.press("Escape");
    expect(await page.evaluate(() => window.subject.drawings.list.length)).toBe(1);
  });
});
