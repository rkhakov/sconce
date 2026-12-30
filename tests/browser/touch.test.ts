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
  return { page, fingers: new Fingers(await page.context().newCDPSession(page)) };
};

class Fingers {
  constructor(readonly session: CDPSession) {}

  private send(type: "touchStart" | "touchMove" | "touchEnd", at: readonly At[]) {
    const touchPoints = at.map(([x, y], id) => ({ x, y, id }));
    return this.session.send("Input.dispatchTouchEvent", { type, touchPoints });
  }
  down = (...at: At[]) => this.send("touchStart", at);
  move = (...at: At[]) => this.send("touchMove", at);
  up = () => this.send("touchEnd", []);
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
    await fingers.session.send("Input.dispatchTouchEvent", {
      type: "touchCancel",
      touchPoints: [],
    });
    await expect.poll(list).toEqual(before);
    const start = await range(page);
    await fingers.drag([100, 100], [180, 100]);
    expect((await range(page)).from).toBeLessThan(start.from);
  });
});
