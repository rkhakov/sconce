import type { Page } from "playwright-core";
import { describe, expect, it } from "vitest";
import { click, useBrowser } from "./setup";

const open = useBrowser();

/** A workspace of 1000 × `height` pixels. */
const mount = async (indicators: string[] = [], height = 600, russian = false): Promise<Page> => {
  const page = await open();
  await page.evaluate(
    ({ indicators, height, russian }) => {
      const container = document.getElementById("c")!;
      container.style.height = `${height}px`;
      window.layout = new window.ui.Workspace(container, {
        messages: russian ? window.ui.ru : {},
        chart: { data: window.makeBars(300), symbol: "BTC", timeframe: "1h", indicators },
      }).layout;
      window.subject = window.layout.active;
    },
    { indicators, height, russian },
  );
  await frame(page);
  return page;
};
const frame = (page: Page) =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))));

describe("a search dialog", () => {
  it("closes on a click beside it, but not in the space around its search box", async () => {
    const page = await mount();
    await page.getByRole("button", { name: "Indicators" }).click();
    const box = (await page.locator(".svechka-search-box").boundingBox())!;
    const dialog = page.getByRole("dialog");
    await click(page, [box.x - 8, box.y + 10]);
    expect(await dialog.count()).toBe(1);
    await click(page, [10, 300]);
    expect(await dialog.count()).toBe(0);
  });
});

describe("settings", () => {
  it("offer any value for a share without a step", async () => {
    const page = await mount();
    await page.evaluate(() => {
      const { drawingRegistry, registerDrawing } = window.svechka;
      const share = { kind: "number", label: "Share", default: 0.35, min: 0, max: 1 } as const;
      registerDrawing({ ...drawingRegistry.get("ray")!, type: "sharing", style: { share } });
      const { bars, drawings } = window.subject;
      const points = bars.slice(-40, -38).map(({ time, close }) => ({ time, price: close }));
      drawings.select(drawings.add({ type: "sharing", points }));
    });
    await page.getByRole("button", { name: "Settings" }).click();
    expect(await page.locator("output").textContent()).toBe("35%");
  });
});

describe("the legend", () => {
  it("prints a value in the color of its line, also in a translucent CSS color", async () => {
    const page = await mount(["sma"]);
    const shown = (color: string) =>
      page.evaluate(async (color) => {
        const { indicators } = window.subject;
        const { state, plots } = indicators.computed()[0]!;
        indicators.update(state.id, { styles: { [plots[0]!.id]: { color } } });
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        return getComputedStyle([...document.querySelectorAll(".svechka-value")].at(-1)!).color;
      }, color);
    expect(await shown("rgb(255 0 0 / 60%)")).not.toBe(await shown("rgb(0 0 255 / 60%)"));
  });

  it("stays in place when Tab reaches the buttons of rows that do not fit", async () => {
    const page = await mount(["ema", "sma", "bollinger", "ichimoku", "vwap", "supertrend"], 160);
    const symbol = page.locator(".svechka-legend-symbol");
    const before = await symbol.boundingBox();
    await page.locator(".svechka-surface").focus();
    for (let i = 0; i < 18; i += 1) await page.keyboard.press("Tab");
    const focused = page.locator(".svechka-legend-row:last-child :focus");
    expect(await focused.getAttribute("aria-label")).toBe("Remove");
    expect(await symbol.boundingBox()).toEqual(before);
  });
});

it("a file without charts is refused in the language of the interface", async () => {
  const page = await mount([], 600, true);
  await page.getByRole("button", { name: "Графики в файле" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("menuitem", { name: "Открыть файл" }).click();
  const file = { name: "a.json", mimeType: "application/json", buffer: Buffer.from("{}") };
  await (await chooser).setFiles(file);
  expect(await page.locator(".svechka-message").textContent()).toBe(
    "Не удалось прочитать графики: Invalid saved state: state.version must be 1",
  );
});
