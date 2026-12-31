import type { Page } from "playwright-core";
import { describe, expect, it } from "vitest";
import type { ChartOptions } from "../../src/index";
import { click, drag, useBrowser } from "./setup";

const open = useBrowser();
const HOUR = 3_600_000;

const mount = async (options: Omit<ChartOptions, "feed"> = {}): Promise<Page> => {
  const page = await open();
  await page.evaluate((given) => void window.mount(given), options);
  return page;
};
const range = (page: Page) => page.evaluate(() => window.subject.getVisibleRange()!);
const bars = ({ from, to }: { from: number; to: number }) => (to - from) / HOUR + 1;
const drawings = (page: Page) => page.evaluate(() => window.subject.drawings.list);
const setTool = (page: Page, tool: string) =>
  page.evaluate((type) => window.subject.drawings.setTool(type), tool);
/** Waits until what the last input changed is painted. */
const painted = (page: Page) => page.evaluate(() => window.subject.flush());
const handles = async (page: Page) => {
  await painted(page);
  return page.evaluate(() => window.handles());
};
const points = async (page: Page) => {
  await painted(page);
  return page.evaluate(() => window.points());
};

describe("moving the view", () => {
  it("drags the bars along with the pointer", async () => {
    const page = await mount();
    const before = await range(page);
    await drag(page, [400, 200], [600, 240]);
    const after = await range(page);
    // 200 pixels at 8 pixels per bar.
    expect((before.from - after.from) / HOUR).toBeCloseTo(25);
    expect((before.to - after.to) / HOUR).toBeCloseTo(25);
  });

  it("zooms around the pointer with the wheel, and with Ctrl or a pinch", async () => {
    const page = await mount();
    await drag(page, [300, 200], [800, 200]);
    const timeAt = () => page.evaluate(() => window.view.timeAt(300));
    await painted(page);
    const under = await timeAt();
    const before = bars(await range(page));
    await page.mouse.move(300, 200);
    await page.mouse.wheel(0, -200);
    await expect.poll(async () => bars(await range(page))).toBeLessThan(before);
    await painted(page);
    expect(await timeAt()).toBe(under);
    const near = bars(await range(page));
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, 60);
    await page.keyboard.up("Control");
    await expect.poll(async () => bars(await range(page))).toBeGreaterThan(near);
    await painted(page);
    expect(await timeAt()).toBe(under);
  });

  it("pans with a sideways wheel and keeps the crosshair under the pointer", async () => {
    const page = await mount();
    await drag(page, [300, 200], [800, 200]);
    await page.mouse.move(300, 200);
    const before = await range(page);
    await page.mouse.wheel(-160, 0);
    await expect.poll(async () => (before.from - (await range(page)).from) / HOUR).toBeCloseTo(20);
    // The crosshair's vertical line crosses the empty strip above the bars.
    expect(await page.evaluate(() => window.inked(296, 2, 9, 12))).toBe(true);
  });

  it("scales time and price by dragging the axes and starts over on a double click", async () => {
    const page = await mount();
    const start = await range(page);
    await drag(page, [500, 590], [650, 590]);
    expect(bars(await range(page))).toBeGreaterThan(bars(start) * 1.5);
    await page.mouse.dblclick(500, 590);
    expect(bars(await range(page))).toBeCloseTo(bars(start));

    const height = () =>
      page.evaluate(() => {
        window.subject.flush();
        return window.view.y(100) - window.view.y(110);
      });
    const auto = await height();
    await drag(page, [980, 200], [980, 300]);
    expect(await height()).toBeLessThan(auto * 0.8);
    // Now the price can be dragged as well.
    const y = () => page.evaluate(() => (window.subject.flush(), window.view.y(300)));
    const before = await y();
    await drag(page, [400, 200], [400, 260]);
    expect((await y()) - before).toBeCloseTo(60);
    await page.mouse.dblclick(980, 200);
    expect(await height()).toBeCloseTo(auto);
  });

  it("moves and zooms with the keyboard", async () => {
    const page = await mount();
    await click(page, [400, 200]);
    const start = await range(page);
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Shift+ArrowLeft");
    expect((start.to - (await range(page)).to) / HOUR).toBeCloseTo(11);
    await page.keyboard.press("+");
    expect(bars(await range(page))).toBeLessThan(bars(start));
    await page.keyboard.press("Home");
    const home = await range(page);
    const first = await page.evaluate(() => window.subject.bars[0]!.time);
    expect(Math.abs(home.from - first)).toBeLessThanOrEqual(HOUR);
    await page.keyboard.press("End");
    expect((await range(page)).to).toBeCloseTo(start.to);
  });

  it("stops with a button that was let go out of sight, as behind a context menu", async () => {
    const page = await mount();
    const mouse = await page.context().newCDPSession(page);
    const send = (type: "mousePressed" | "mouseMoved", x: number, buttons: number) =>
      mouse.send("Input.dispatchMouseEvent", {
        ...{ type, x, y: 200, buttons, clickCount: 1 },
        button: buttons ? "left" : "none",
      });
    await send("mousePressed", 400, 1);
    await send("mouseMoved", 440, 1);
    const before = await range(page);
    await send("mouseMoved", 500, 0);
    await send("mouseMoved", 600, 0);
    expect(await range(page)).toEqual(before);
    // The crosshair follows again.
    expect(await page.evaluate(() => window.inked(596, 2, 9, 12))).toBe(true);
  });

  it("still goes to the range that is loading after a key that does not move it", async () => {
    const page = await open();
    const from = await page.evaluate(() => {
      const bars = window.makeBars(3000);
      const chart = window.mount({
        feed: {
          getBars: ({ before }) =>
            before === undefined
              ? Promise.resolve({ bars: bars.slice(-1000), hasMore: true })
              : new Promise((resolve) => {
                  window.log.push(() => resolve({ bars: bars.slice(0, 2000), hasMore: false }));
                }),
        },
      });
      return new Promise<number>((done) =>
        chart.on("statusChange", () => {
          const { time } = bars[500]!;
          chart.setVisibleRange({ from: time, to: bars[600]!.time });
          done(time);
        }),
      );
    });
    await page.evaluate(() => {
      const { drawings, element } = window.subject;
      const points = [{ time: window.START, price: 100 }];
      const surface = element.querySelector<HTMLElement>(".svechka-surface")!;
      const press = (key: string, ctrlKey = false) =>
        surface.dispatchEvent(new KeyboardEvent("keydown", { key, ctrlKey }));
      for (const key of ["Escape", "Delete"]) {
        drawings.select(drawings.add({ type: "horizontalLine", points }));
        press(key);
      }
      press("z", true);
      (window.log[0] as () => void)();
    });
    await expect.poll(async () => (await range(page)).from).toBeCloseTo(from);
  });

  it("leaves the wheel to the page when told to, except for pinches", async () => {
    const page = await mount({ wheelZoom: false });
    await page.addStyleTag({ content: "body { height: 3000px }" });
    await page.mouse.move(400, 200);
    const before = await range(page);
    await page.mouse.wheel(0, 120);
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(120);
    expect(await range(page)).toEqual(before);
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -60);
    await page.keyboard.up("Control");
    await expect.poll(async () => bars(await range(page))).toBeLessThan(bars(before));
    expect(await page.evaluate(() => scrollY)).toBe(120);
  });

  it("takes the crosshair and the hover handles away with the pointer", async () => {
    const page = await open();
    await page.evaluate(() => {
      document.getElementById("c")!.style.width = "800px";
      const chart = window.mount();
      chart.drawings.add({ type: "horizontalLine", points: [{ time: window.START, price: 390 }] });
      chart.on("crosshair", (event) => window.log.push(event));
      chart.flush();
    });
    const [[x, y]] = (await handles(page)) as [[number, number]];
    const handle = () =>
      page.evaluate(([x, y]) => window.inked(x! - 3, y! + 3, 6, 1), [x, y] as const);
    await page.mouse.move(400, y);
    expect(await handle()).toBe(true);
    await page.mouse.move(900, 300);
    expect(await handle()).toBe(false);
    expect(await page.evaluate(() => window.log.at(-1))).toBeNull();
    // Also when the button is released outside.
    await drag(page, [400, 200], [900, 200]);
    await expect.poll(() => page.evaluate(() => window.log.at(-1))).toBeNull();
  });
});

describe("panes", () => {
  it.each([1, 2, 4])(
    "trade height across the line between them, with %d indicators",
    async (count) => {
      const page = await mount({
        indicators: ["rsi", "macd", "atr", "stochastic"].slice(0, count),
      });
      const panes = () => page.evaluate(() => window.subject.panes);
      for (let line = 1; line <= count; line += 1) {
        const before = await panes();
        const { top } = before[line]!;
        const by = line % 2 ? -20 : 15;
        await drag(page, [400, top], [400, top + by]);
        const after = await panes();
        expect(Math.abs(after[line]!.top - top - by)).toBeLessThanOrEqual(1);
        after.forEach(({ height }, i) => {
          if (i !== line && i !== line - 1)
            expect(Math.abs(height - before[i]!.height)).toBeLessThanOrEqual(1);
        });
      }
      // No pane can be squeezed away.
      await drag(page, [400, (await panes())[1]!.top], [400, 5]);
      for (const { height } of await panes()) expect(height).toBeGreaterThanOrEqual(31);
    },
  );
});

const TOOLS = [
  "trendLine",
  "ray",
  "extendedLine",
  "horizontalLine",
  "verticalLine",
  "rectangle",
  "channel",
  "fibRetracement",
  "arrow",
  "measure",
  "text",
];
const CORNERS = [
  [300, 150],
  [420, 260],
  [500, 330],
] as const;

describe("placing drawings", () => {
  it("covers every built-in tool in these tests", async () => {
    const page = await open();
    const types = await page.evaluate(() =>
      window.svechka.drawingRegistry.list().map(({ type }) => type),
    );
    expect(types.toSorted()).toEqual(TOOLS.toSorted());
  });

  it.each(TOOLS)(
    "%s: by clicks, then changed by every handle and moved as a whole",
    async (tool) => {
      const page = await mount({ crosshair: "hidden" });
      await setTool(page, tool);
      const count = await page.evaluate(
        (type) => window.svechka.drawingRegistry.get(type)!.points,
        tool,
      );
      for (const at of CORNERS.slice(0, count)) await click(page, at);
      const [drawing] = await drawings(page);
      expect(drawing!.type).toBe(tool);
      (await points(page)).forEach(([x, y], i) => {
        expect(Math.abs(x! - CORNERS[i]![0])).toBeLessThanOrEqual(4);
        expect(Math.abs(y! - CORNERS[i]![1])).toBeLessThanOrEqual(1);
      });
      expect(
        await page.evaluate(() => [window.subject.drawings.selected, window.subject.drawings.tool]),
      ).toEqual([drawing!.id, null]);

      const total = (await handles(page)).length;
      for (let i = 0; i < total; i += 1) {
        const before = await drawings(page);
        const [x, y] = (await handles(page))[i]!;
        await drag(page, [x!, y!], [x! + 40, y! + 24]);
        // Edges and lines follow in one direction only, but always end up under the pointer.
        const box = [x! + 40 - 5, y! + 24 - 5] as const;
        expect(await page.evaluate(([x, y]) => window.inked(x, y, 10, 10), box)).toBe(true);
        expect((await drawings(page))[0]!.points).not.toEqual(before[0]!.points);
        await page.keyboard.press("ControlOrMeta+z");
        expect(await drawings(page)).toEqual(before);
      }

      const before = await points(page);
      // A point on every one of these tools that is not a handle.
      const [grabX, grabY] =
        tool === "horizontalLine"
          ? [600, CORNERS[0][1]]
          : tool === "verticalLine"
            ? [before[0]![0]!, 400]
            : tool === "rectangle"
              ? [330, before[0]![1]!]
              : tool === "text"
                ? [before[0]![0]! + 16, before[0]![1]! + 10]
                : [
                    before[0]![0]! + (before[1]![0]! - before[0]![0]!) * 0.25,
                    before[0]![1]! + (before[1]![1]! - before[0]![1]!) * 0.25,
                  ];
      await drag(page, [grabX, grabY], [grabX + 80, grabY + 30]);
      (await points(page)).forEach(([x, y], i) => {
        expect(x! - before[i]![0]!).toBeCloseTo(80);
        expect(Math.abs(y! - before[i]![1]! - 30)).toBeLessThanOrEqual(1);
      });
      await page.keyboard.press("ControlOrMeta+z");
      expect(await points(page)).toEqual(before);
    },
  );

  it.each(TOOLS)("%s: by pressing, dragging and letting go", async (tool) => {
    const page = await mount();
    await setTool(page, tool);
    await drag(page, CORNERS[0], CORNERS[1]);
    if (tool === "channel") await click(page, CORNERS[2]);
    expect(await drawings(page)).toHaveLength(1);
    expect(await page.evaluate(() => window.subject.drawings.tool)).toBeNull();
    // Placing is one step.
    await page.keyboard.press("ControlOrMeta+z");
    expect(await drawings(page)).toHaveLength(0);
  });

  it("puts the last point where the button is let go, and shows it until then", async () => {
    const page = await mount({ crosshair: "hidden" });
    const placed = async () => (await drawings(page)).length;
    const lineAt = (y: number) => page.evaluate((top) => window.inked(600, top, 4, 4), y - 2);
    await setTool(page, "horizontalLine");
    await page.mouse.move(400, 200);
    await page.mouse.down();
    expect([await placed(), await lineAt(200)]).toEqual([0, true]);
    await page.mouse.move(400, 300, { steps: 3 });
    expect([await placed(), await lineAt(200), await lineAt(300)]).toEqual([0, false, true]);
    await page.mouse.up();
    expect([await placed(), await lineAt(300)]).toEqual([1, true]);

    await setTool(page, "trendLine");
    await click(page, [300, 150]);
    await page.mouse.move(400, 250);
    await page.mouse.down();
    await page.mouse.move(500, 330, { steps: 3 });
    expect(await placed()).toBe(1);
    await page.mouse.up();
    const [, [x, y]] = (await points(page)) as [number[], [number, number]];
    expect(Math.abs(x - 500)).toBeLessThanOrEqual(4);
    expect(Math.abs(y - 330)).toBeLessThanOrEqual(1);
  });

  it("lets the axis and the line between panes be dragged before the last point", async () => {
    const page = await mount({ indicators: ["rsi"] });
    const layout = () =>
      page.evaluate(() => {
        window.subject.flush();
        return [window.subject.panes[1]!.top, window.view.y(100) - window.view.y(110)] as const;
      });
    await setTool(page, "trendLine");
    await click(page, [300, 150]);
    const [top, height] = await layout();
    await drag(page, [500, top], [500, top - 40]);
    await drag(page, [980, 100], [980, 250]);
    const [movedTop, scaled] = await layout();
    expect(Math.abs(movedTop - top + 40)).toBeLessThanOrEqual(1);
    expect(scaled).toBeLessThan(height * 0.7);
    await click(page, [500, 250]);
    expect(await drawings(page)).toHaveLength(1);
  });

  it("works on an indicator's pane", async () => {
    const page = await mount({ indicators: ["rsi"] });
    await setTool(page, "trendLine");
    await drag(page, [300, 500], [400, 540]);
    const [drawing] = await drawings(page);
    const id = await page.evaluate(() => window.subject.indicators.list[0]!.id);
    expect(drawing!.pane).toBe(id);
    for (const { price } of drawing!.points) {
      expect(price).toBeGreaterThan(0);
      expect(price).toBeLessThan(100);
    }
  });

  it("starts over when the pane it began on is gone", async () => {
    const page = await open();
    await page.evaluate(() => {
      window.mount().indicators.add("rsi");
      window.subject.flush();
    });
    await setTool(page, "trendLine");
    await click(page, [300, 500]);
    await page.keyboard.press("Control+z");
    await click(page, [400, 200]);
    expect(await drawings(page)).toHaveLength(0);
    await click(page, [500, 250]);
    expect(await page.evaluate(() => window.subject.drawings.list.map(({ pane }) => pane))).toEqual(
      ["main"],
    );
  });

  it("keeps the tool in hand when asked to", async () => {
    const page = await mount();
    await page.evaluate(() => {
      window.subject.drawings.keepTool = true;
      window.subject.drawings.setTool("horizontalLine");
    });
    for (const y of [100, 200, 300]) await click(page, [400, y]);
    expect(await drawings(page)).toHaveLength(3);
    expect(await page.evaluate(() => window.subject.drawings.tool)).toBe("horizontalLine");
  });

  it("snaps to the prices of a bar as the magnet says, and Ctrl turns that around", async () => {
    const page = await mount();
    const place = async (magnet: "off" | "weak" | "strong", dy: number, control = false) => {
      // Bar 250 closes at 350 and its high is 351.
      const [x, y] = await page.evaluate((mode) => {
        const { subject: chart, view } = window;
        chart.drawings.magnet = mode;
        chart.drawings.setTool("horizontalLine");
        const bar = chart.bars[250]!;
        return [view.x(bar.time), view.y(bar.high)] as const;
      }, magnet);
      if (control) await page.keyboard.down("Control");
      await click(page, [x, y - dy]);
      if (control) await page.keyboard.up("Control");
      return (await drawings(page)).at(-1)!.points[0]!.price;
    };
    expect(await place("strong", 60)).toBe(351);
    expect(await place("weak", 60)).toBeGreaterThan(355);
    expect(await place("weak", 9)).toBe(351);
    expect(await place("off", 9)).toBeGreaterThan(351);
    expect(await place("off", 60, true)).toBe(351);
    expect(await place("strong", 60, true)).toBeGreaterThan(355);
  });

  it("straightens lines while Shift is held, when placing and when changing them", async () => {
    const page = await mount();
    await setTool(page, "trendLine");
    await click(page, [300, 200]);
    await page.keyboard.down("Shift");
    await click(page, [420, 212]);
    let [a, b] = (await points(page)) as [number[], number[]];
    expect(Math.abs(a[1]! - b[1]!)).toBeLessThanOrEqual(1);
    await drag(page, b, [a[0]! + 80, a[1]! + 90]);
    await page.keyboard.up("Shift");
    [a, b] = (await points(page)) as [number[], number[]];
    // 45 degrees, but for snapping to bars.
    expect(Math.abs(b[0]! - a[0]! - (b[1]! - a[1]!))).toBeLessThanOrEqual(5);
    expect(b[0]! - a[0]!).toBeGreaterThan(60);
  });

  it("straightens lines with the magnet on as well", async () => {
    const page = await mount();
    await page.evaluate(() => (window.subject.drawings.magnet = "strong"));
    await setTool(page, "trendLine");
    await click(page, [300, 200]);
    const rise = async () => {
      const [a, b] = (await points(page)) as [number[], number[]];
      return Math.abs(b[1]! - a[1]!);
    };
    // The first point went to a price of its bar.
    const y = await page.evaluate(() => {
      const { subject: chart, view } = window;
      return view.y(chart.bars[view.indexOf(view.timeAt(300))]!.close);
    });
    await page.keyboard.down("Shift");
    await click(page, [480, y + 10]);
    expect(await rise()).toBeLessThanOrEqual(1);
    const [, handle] = await handles(page);
    await drag(page, handle!, [handle![0]! + 80, handle![1]! + 12]);
    await page.keyboard.up("Shift");
    expect(await rise()).toBeLessThanOrEqual(1);
  });

  it("are not double-clicked by the clicks that place them", async () => {
    const page = await mount();
    await page.evaluate(
      () => void window.subject.on("doubleClick", ({ drawing }) => window.log.push(drawing)),
    );
    const doubleClicked = () => page.evaluate(() => window.log.length);
    await setTool(page, "horizontalLine");
    await page.mouse.dblclick(400, 200);
    await setTool(page, "trendLine");
    await click(page, [300, 300]);
    await page.mouse.dblclick(500, 330);
    expect(await drawings(page)).toHaveLength(2);
    expect(await doubleClicked()).toBe(0);
    await page.mouse.dblclick(400, 200);
    expect(await doubleClicked()).toBe(1);
  });

  it("lets a rectangle's edge follow the pointer while Shift is held", async () => {
    const page = await mount();
    await setTool(page, "rectangle");
    await drag(page, [300, 150], [420, 260]);
    for (let i = 0; i < 8; i += 1) {
      const [x, y] = (await handles(page))[i]!;
      await page.keyboard.down("Shift");
      await drag(page, [x!, y!], [x! + 24, y! + 16]);
      await page.keyboard.up("Shift");
      const [nx, ny] = (await handles(page))[i]!;
      expect(Math.max(nx! - x!, ny! - y!)).toBeGreaterThan(14);
      expect(Math.max(Math.abs(nx! - x!), Math.abs(ny! - y!))).toBeLessThan(30);
      await page.keyboard.press("ControlOrMeta+z");
    }
  });
});

describe("Escape", () => {
  it("backs out one stage at a time", async () => {
    const page = await mount();
    const state = () =>
      page.evaluate(() => {
        const { drawings } = window.subject;
        return [drawings.list.length, drawings.tool, drawings.selected !== null];
      });
    await setTool(page, "trendLine");
    await click(page, [300, 200]);
    await page.mouse.move(400, 250);
    expect(await page.evaluate(() => window.inked(296, 196, 8, 8))).toBe(true);
    await page.keyboard.press("Escape");
    await page.mouse.move(700, 400);
    expect(await page.evaluate(() => window.inked(296, 196, 8, 8))).toBe(false);
    expect(await state()).toEqual([0, "trendLine", false]);
    await page.keyboard.press("Escape");
    expect(await state()).toEqual([0, null, false]);

    await setTool(page, "trendLine");
    await drag(page, [300, 200], [400, 250]);
    const before = await drawings(page);
    await page.mouse.move(400, 250);
    await page.mouse.down();
    await page.mouse.move(500, 300, { steps: 3 });
    await page.keyboard.press("Escape");
    expect(await drawings(page)).toEqual(before);
    await page.mouse.move(550, 320);
    await page.mouse.up();
    expect(await drawings(page)).toEqual(before);
    expect(await state()).toEqual([1, null, true]);
    await page.keyboard.press("Escape");
    expect(await state()).toEqual([1, null, false]);
  });

  it("is left to the page when there is nothing to back out of", async () => {
    const page = await mount();
    await click(page, [400, 200]);
    const prevented = await page.evaluate(
      () =>
        !window.subject.element.firstElementChild!.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
        ),
    );
    expect(prevented).toBe(false);
  });
});

describe("selected drawings", () => {
  const withLine = async (locked = false) => {
    const page = await mount();
    await page.evaluate((locked) => {
      const { subject: chart, START } = window;
      const time = (index: number) => START + index * 3_600_000;
      chart.drawings.add({
        type: "trendLine",
        locked,
        points: [
          { time: time(220), price: 300 },
          { time: time(260), price: 380 },
        ],
      });
      chart.flush();
    }, locked);
    const [a, b] = (await points(page)) as [number[], number[]];
    return { page, a, b, middle: [(a[0]! + b[0]!) / 2, (a[1]! + b[1]!) / 2] };
  };

  it("are picked by clicking them and dropped by clicking next to them", async () => {
    const { page, middle } = await withLine();
    const selected = () => page.evaluate(() => window.subject.drawings.selected !== null);
    await click(page, middle);
    expect(await selected()).toBe(true);
    expect(await page.evaluate(() => window.subject.history.canUndo)).toBe(true);
    await click(page, [middle[0]! + 60, middle[1]!]);
    expect(await selected()).toBe(false);
  });

  it("are deleted with the keyboard and come back with undo", async () => {
    const { page, middle } = await withLine();
    for (const key of ["Delete", "Backspace"]) {
      await click(page, middle);
      await page.keyboard.press(key);
      expect(await drawings(page)).toHaveLength(0);
      await page.keyboard.press("ControlOrMeta+z");
      expect(await drawings(page)).toHaveLength(1);
      await page.keyboard.press("ControlOrMeta+Shift+z");
      expect(await drawings(page)).toHaveLength(0);
      await page.keyboard.press("ControlOrMeta+z");
    }
  });

  it("stay where they are when locked, and the drag moves the chart", async () => {
    const { page, middle, b } = await withLine(true);
    const before = await drawings(page);
    const start = await range(page);
    await drag(page, middle, [middle[0]! + 80, middle[1]!]);
    await drag(page, [b[0]! + 80, b[1]!], [b[0]! + 160, b[1]!]);
    await page.keyboard.press("Delete");
    expect(await drawings(page)).toEqual(before);
    expect((start.from - (await range(page)).from) / HOUR).toBeCloseTo(20);
    expect(await page.evaluate(() => window.subject.drawings.selected !== null)).toBe(true);
  });

  it("are one undo step per drag, also when undo is pressed in the middle of one", async () => {
    const { page, middle } = await withLine();
    const start = await drawings(page);
    await page.mouse.move(middle[0]!, middle[1]!);
    await page.mouse.down();
    await page.mouse.move(middle[0]! + 40, middle[1]!, { steps: 5 });
    await page.keyboard.press("ControlOrMeta+z");
    await page.mouse.move(middle[0]! + 80, middle[1]!, { steps: 5 });
    await page.mouse.up();
    expect(await drawings(page)).not.toEqual(start);
    await page.keyboard.press("ControlOrMeta+z");
    expect(await drawings(page)).toEqual(start);
  });

  it("leave no undo step when they end where they began", async () => {
    const { page, middle } = await withLine();
    const start = await drawings(page);
    await page.evaluate(() => {
      const { drawings, history } = window.subject;
      drawings.update(drawings.list[0]!.id, { style: { width: 5 } });
      history.undo();
    });
    await drag(page, middle, [middle[0]! + 60, middle[1]!], [middle[0]! + 2, middle[1]!]);
    expect(await drawings(page)).toEqual(start);
    expect(await page.evaluate(() => window.subject.history.canRedo)).toBe(true);
  });

  it("keep what else an open undo step holds when they are dragged back", async () => {
    const { page, middle } = await withLine();
    await page.evaluate(() => {
      const { drawings, history } = window.subject;
      history.begin();
      drawings.update(drawings.list[0]!.id, { style: { color: "up" } });
    });
    const color = () => page.evaluate(() => window.subject.drawings.list[0]!.style.color);
    await drag(page, middle, [middle[0]! + 60, middle[1]!], [middle[0]! + 2, middle[1]!]);
    expect(await color()).toBe("up");
    await page.keyboard.press("ControlOrMeta+z");
    expect(await color()).toBe("accent");
  });

  it("are undone and redone on a Russian keyboard", async () => {
    const { page } = await withLine();
    const press = (key: string, code: string, shiftKey = false) =>
      page.evaluate(
        (init) =>
          window.subject.element
            .querySelector(".svechka-surface")!
            .dispatchEvent(new KeyboardEvent("keydown", { ...init, ctrlKey: true })),
        { key, code, shiftKey },
      );
    await press("я", "KeyZ");
    expect(await drawings(page)).toHaveLength(0);
    await press("Я", "KeyZ", true);
    expect(await drawings(page)).toHaveLength(1);
    await press("я", "KeyZ");
    await press("н", "KeyY");
    expect(await drawings(page)).toHaveLength(1);
  });

  it("may be removed by whoever hears that they were selected", async () => {
    const { page, middle } = await withLine();
    await page.evaluate(() => {
      const { drawings } = window.subject;
      window.subject.on("selectionChange", ({ selected }) => {
        if (selected) drawings.remove(selected);
      });
    });
    const before = await range(page);
    await drag(page, middle, [middle[0]! + 80, middle[1]!]);
    expect(await drawings(page)).toHaveLength(0);
    expect((before.from - (await range(page)).from) / HOUR).toBeCloseTo(10);
  });

  it("report a double click", async () => {
    const { page, middle } = await withLine();
    await page.evaluate(
      () => void window.subject.on("doubleClick", ({ drawing }) => window.log.push(drawing)),
    );
    await page.mouse.dblclick(middle[0]!, middle[1]!);
    await page.mouse.dblclick(100, 60);
    const [drawing] = await drawings(page);
    expect(await page.evaluate(() => window.log)).toEqual([drawing!.id, null]);
  });
});

describe("clicks", () => {
  it("report the bar and the marker under the pointer", async () => {
    const page = await mount();
    const [x, y] = await page.evaluate(() => {
      const chart = window.subject;
      const { time, high } = chart.bars[250]!;
      chart.setMarkers([
        { id: "sold", time: time + 60_000, position: "above", shape: "arrowDown", color: "down" },
        { id: "far", time: 0, position: "above", shape: "circle", color: "down" },
      ]);
      chart.on("click", ({ bar, pane }) => window.log.push([bar!.close, pane]));
      chart.on("markerClick", ({ id }) => window.log.push(id));
      chart.flush();
      return [window.view.x(time), window.view.y(high) - 11] as const;
    });
    await click(page, [x, y]);
    await click(page, [x, 500]);
    expect(await page.evaluate(() => window.log)).toEqual(["sold", [350, "main"], [350, "main"]]);
  });

  it("reach the marker and the plot under a drawing, which stays selected", async () => {
    const page = await mount();
    const at = await page.evaluate(() => {
      const chart = window.subject;
      const { time, high } = chart.bars[250]!;
      chart.drawings.add({ type: "horizontalLine", points: [{ time, price: high }] });
      chart.setMarkers([
        { id: "sold", time, position: "price", price: high, shape: "circle", color: "down" },
      ]);
      chart.on("click", ({ pane }) => window.log.push(pane));
      chart.on("markerClick", ({ id }) => window.log.push(id));
      chart.flush();
      return [window.view.x(time), window.view.y(high)] as const;
    });
    await click(page, at);
    await click(page, [at[0] + 100, at[1]]);
    expect(await page.evaluate(() => window.log)).toEqual(["sold", "main", "main"]);
    expect(await page.evaluate(() => window.subject.drawings.selected)).not.toBeNull();
    await drag(page, at, [at[0], at[1] + 50]);
    expect(await page.evaluate(() => window.log.length)).toBe(3);
  });

  it("on a marker may open another market", async () => {
    const page = await mount();
    const at = await page.evaluate(() => {
      const chart = window.subject;
      const { time, high } = chart.bars[250]!;
      chart.setMarkers([
        { id: "sold", time, position: "price", price: high, shape: "circle", color: "down" },
      ]);
      chart.on("markerClick", () => chart.setMarket({ symbol: "ETH" }));
      chart.on("click", ({ pane }) => window.log.push(pane));
      chart.flush();
      return [window.view.x(time), window.view.y(high)] as const;
    });
    await click(page, at);
    expect(await page.evaluate(() => [window.subject.symbol, window.log])).toEqual(["ETH", []]);
  });

  it("of a daily chart are shown on the first bar of their day in one of trading hours", async () => {
    const page = await open();
    const [shown, first, before] = await page.evaluate(() => {
      const { START, makeBars, inked } = window;
      const [hour, day] = [3_600_000, 86_400_000];
      const opens = [0, 1, 2].map((i) => START + i * day + 9 * hour);
      const chart = window.mount({ data: opens.flatMap((time) => makeBars(7, time)) });
      const points = [{ time: START + day, price: 100 }];
      chart.drawings.add({ type: "verticalLine", points });
      chart.flush();
      const at = (time: number) => inked(window.view.x(time) - 1, 20, 3, 1);
      return [inked(0, 20, 900, 1), at(opens[1]!), at(opens[1]! - 18 * hour)];
    });
    expect([shown, first, before]).toEqual([true, true, false]);
  });

  it("do nothing when the bars went away while the button was down", async () => {
    const page = await mount();
    await page.mouse.move(400, 200);
    await page.mouse.down();
    await page.evaluate(() => window.subject.setMarket({ symbol: "ETH" }));
    await page.mouse.up();
    await page.evaluate(() => window.subject.setData(window.makeBars(300)));
    await setTool(page, "trendLine");
    await drag(page, [300, 200], [400, 250]);
    await page.mouse.move(350, 225);
    await page.mouse.down();
    await page.mouse.move(380, 260, { steps: 3 });
    await page.evaluate(() => window.subject.setMarket({ timeframe: "4h" }));
    await page.mouse.move(420, 280, { steps: 3 });
    await page.mouse.up();
    expect(await drawings(page)).toHaveLength(1);
  });
});
