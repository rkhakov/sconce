// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  chartTypeRegistry,
  drawingRegistry,
  indicatorRegistry,
  type BarInput,
  type ChartOptions,
  type Fields,
} from "../src";
import { fieldDefaults, type FieldValues } from "../src/fields";
import { attachLegend, ru, Workspace, type WorkspaceOptions } from "../src/ui";
import { makeChart, useDom } from "./dom";
import { HOUR } from "./helpers";

const fieldTexts = (fields: Fields): string[] =>
  Object.values(fields).flatMap((field) => [
    field.label,
    ...(field.kind === "select" ? field.options.map((option) => option.label) : []),
  ]);

/** Values that switch on everything optional, so that every plot an indicator can have is listed. */
const everythingOn = (fields: Fields): FieldValues<Fields> => ({
  ...fieldDefaults(fields),
  ...Object.fromEntries(
    Object.entries(fields).flatMap(([key, field]) =>
      field.kind === "boolean" ? [[key, true]] : [],
    ),
  ),
});

const untranslated = (texts: readonly string[]) => [
  ...new Set(texts.filter((text) => !Object.hasOwn(ru, text))),
];

describe("Russian interface", () => {
  it("names every indicator, its settings and its lines", () => {
    const texts = indicatorRegistry
      .list()
      .flatMap(({ name, shortName, params, plots }) => [
        name,
        shortName,
        ...fieldTexts(params),
        ...(typeof plots === "function" ? plots(everythingOn(params)) : plots).map(
          (plot) => plot.label,
        ),
      ]);
    expect(texts).toContain("Lower band");
    expect(untranslated(texts)).toEqual([]);
  });

  it("names every drawing tool and its settings", () => {
    const texts = drawingRegistry.list().flatMap(({ name, style }) => [name, ...fieldTexts(style)]);
    expect(untranslated(texts)).toEqual([]);
  });

  it("names every chart type and its settings", () => {
    const texts = chartTypeRegistry
      .list()
      .flatMap(({ name, options }) => [name, ...fieldTexts(options)]);
    expect(untranslated(texts)).toEqual([]);
  });

  it("translates every text of the toolbars, menus and dialogs", () => {
    const folder = "src/ui";
    const texts = readdirSync(folder).flatMap((file) =>
      // Texts are written out where they are used: t("Undo"). Labels of definitions are not.
      [...readFileSync(`${folder}/${file}`, "utf8").matchAll(/\bt\(\s*("(?:[^"\\]|\\.)*")/g)].map(
        (match) => JSON.parse(match[1]!) as string,
      ),
    );
    expect(texts).toContain("Reset to defaults");
    expect(untranslated(texts)).toEqual([]);
  });

  it("keeps the values that a text mentions", () => {
    const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    const broken = Object.entries(ru).filter(
      ([english, russian]) => placeholders(english).join() !== placeholders(russian).join(),
    );
    expect(broken).toEqual([]);
  });
});

useDom();
// Also missing from jsdom.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
  this.dispatchEvent(new Event("close"));
};

const bars: BarInput[] = [
  { time: 0, open: 100, high: 110, low: 90, close: 100, volume: 5 },
  { time: HOUR, open: 100, high: 130, low: 95, close: 125, volume: 6 },
  { time: 2 * HOUR, open: 125, high: 126, low: 99, close: 100, volume: 7 },
];
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
const defaults: ChartOptions = { symbol: "ACME", timeframe: "1h", locale: "en" };

let cleanUp: () => void = () => {};
afterEach(() => cleanUp());

const openWorkspace = (options: WorkspaceOptions = {}) => {
  const workspace = new Workspace(document.body, {
    ...options,
    chart: { ...defaults, data: bars, ...options.chart },
  });
  cleanUp = () => workspace.destroy();
  const button = (name: string) => {
    const found = [...workspace.element.querySelectorAll("button")].find(
      (candidate) => (candidate.ariaLabel ?? candidate.textContent) === name,
    );
    if (!found) throw new Error(`There is no button "${name}"`);
    return found;
  };
  return { workspace, chart: workspace.layout.active, button };
};

describe("legend", () => {
  const openChart = (options: ChartOptions) => {
    const chart = makeChart({ ...defaults, ...options });
    const detach = attachLegend(chart);
    const texts = (selector: string) =>
      [...chart.element.querySelectorAll(`${selector} > [aria-hidden]`)].map(
        (element) => element.textContent,
      );
    return { chart, detach, values: () => texts(".svechka-value") };
  };

  it("shows the last bar, and the one under the crosshair while there is one", async () => {
    const { chart, values } = openChart({ data: bars });
    expect(values()).toEqual(["125.00", "126.00", "99.00", "100.00", "-25.00", "-20.00%"]);
    chart.setCrosshair({ time: HOUR });
    await nextFrame();
    expect(values()).toEqual(["100.00", "130.00", "95.00", "125.00", "+25.00", "+25.00%"]);
    chart.setCrosshair(null);
    await nextFrame();
    expect(values()[3]).toBe("100.00");
  });

  it("prints no price in the clear when the host masks prices", () => {
    const { values } = openChart({ data: bars, formatPrice: () => "***", indicators: ["sma"] });
    expect(values()).toEqual(["***", "***", "***", "***", "***", "-20.00%", "–"]);
  });

  it("tells indicators apart by the settings that matter", () => {
    const { chart } = openChart({
      data: bars,
      indicators: [
        { type: "ema", params: { length: 50, source: "open" }, timeframe: "4h" },
        "rsi",
        "volume",
        { type: "volume", params: { showAverage: true } },
      ],
    });
    const names = [...chart.element.querySelectorAll('[role="group"][aria-label]')].map((row) =>
      row.getAttribute("aria-label"),
    );
    expect(names).toEqual([
      "Prices",
      "Exponential Moving Average 50 Open 4h",
      "Volume",
      "Volume 20",
      "Relative Strength Index 14",
    ]);
  });

  it("offers another try when the data could not be loaded", async () => {
    let healthy = false;
    const getBars = async () => {
      if (!healthy) throw new Error("The server answered 503");
      return { bars, hasMore: false };
    };
    const { chart, values } = openChart({ feed: { getBars } });
    const status = chart.element.querySelector('[role="status"]')!;
    await vi.waitFor(() => expect(status.textContent).toContain("The server answered 503"));
    healthy = true;
    status.querySelector("button")!.click();
    await vi.waitFor(() => expect(values()[3]).toBe("100.00"));
    expect(status.textContent).toBe("");
  });

  it("says so when a market has no bars", () => {
    const { chart } = openChart({ data: [] });
    expect(chart.element.querySelector('[role="status"]')!.textContent).toBe("No data");
  });

  it("keeps the focus on a button while rows come and go around it", async () => {
    const { chart } = openChart({ data: bars, indicators: ["ema"] });
    chart.element.querySelector<HTMLElement>('[aria-label="Settings"]')!.focus();
    chart.indicators.add("rsi");
    await nextFrame();
    expect(document.activeElement!.ariaLabel).toBe("Settings");
  });

  it("leaves the chart as it was when it is detached", () => {
    const { chart, detach } = openChart({ data: bars });
    detach();
    expect(chart.element.querySelector(".svechka-legend")).toBeNull();
  });
});

describe("workspace", () => {
  it("offers the timeframes of the symbol before those of the options", async () => {
    const getBars = async () => ({ bars, hasMore: false });
    const { workspace } = openWorkspace({
      timeframes: ["5m", "1h"],
      chart: {
        feed: {
          getBars,
          resolveSymbol: async (symbol) => ({ symbol, timeframes: ["1h", "1d"] }),
        },
      },
    });
    const offered = () =>
      [...workspace.element.querySelectorAll(".svechka-quick button")].map((b) => b.textContent);
    expect(offered()).toEqual(["5m", "1h"]);
    await vi.waitFor(() => expect(offered()).toEqual(["1h", "1D"]));
  });

  it("offers the timeframes of the options when the feed lists none", async () => {
    const { workspace, chart } = openWorkspace({
      timeframes: ["5m", "1h"],
      chart: {
        feed: {
          getBars: async () => ({ bars, hasMore: false }),
          resolveSymbol: async (symbol) => ({ symbol, timeframes: [] }),
        },
      },
    });
    await vi.waitFor(() => expect(chart.symbolInfo).not.toBeNull());
    await nextFrame();
    const offered = [...workspace.element.querySelectorAll(".svechka-quick button")];
    expect(offered.map((b) => b.textContent)).toEqual(["5m", "1h"]);
  });

  it("lets the host select a drawing as soon as there is a chart", () => {
    const points = [{ time: 0, price: 100 }];
    const { chart } = openWorkspace({
      onChart: ({ drawings }) => drawings.select(drawings.add({ type: "horizontalLine", points })),
    });
    expect(chart.drawings.selected).toBe(chart.drawings.list[0]!.id);
  });

  it("wears the theme of the chart, also when the host changes it later", async () => {
    const { workspace, chart } = openWorkspace({ chart: { theme: "light" } });
    expect(workspace.element.style.colorScheme).toBe("light");
    chart.setOptions({ theme: "dark" });
    await nextFrame();
    expect(workspace.element.style.colorScheme).toBe("dark");
  });

  it("adds the indicator whose whole name was typed", async () => {
    const { workspace, chart, button } = openWorkspace();
    button("Indicators").click();
    const input = workspace.element.querySelector<HTMLInputElement>(".svechka-search-input")!;
    input.value = "Volume";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    await vi.waitFor(() =>
      expect(chart.indicators.list.map(({ type }) => type)).toEqual(["volume"]),
    );
  });

  it("adds one indicator, however long Enter is held", async () => {
    const { workspace, chart, button } = openWorkspace();
    button("Indicators").click();
    const input = workspace.element.querySelector(".svechka-search-input")!;
    for (const repeat of [false, true, true])
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", repeat }));
    await nextFrame();
    expect(chart.indicators.list).toHaveLength(1);
  });

  it("finds an indicator with ё in its name when е was typed", async () => {
    const { workspace, chart, button } = openWorkspace({ messages: ru });
    button("Индикаторы").click();
    const input = workspace.element.querySelector<HTMLInputElement>(".svechka-search-input")!;
    input.value = "объем";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    await nextFrame();
    expect(chart.indicators.list.map(({ type }) => type)).toEqual(["volume"]);
  });

  it("asks the host for data when there is no feed", () => {
    const { chart, button } = openWorkspace({ timeframes: ["5m", "1h"] });
    const markets: unknown[] = [];
    chart.on("marketChange", (market) => markets.push(market));
    button("5m").click();
    expect(markets).toEqual([{ symbol: "ACME", timeframe: "5m" }]);
  });

  it("previews settings, forgets them on Cancel and undoes them in one step after OK", () => {
    const { workspace, chart, button } = openWorkspace({ chart: { indicators: ["ema"] } });
    const length = () => chart.indicators.list[0]!.params.length;
    const edit = (value: string) => {
      button("Settings").click();
      const input = workspace.element.querySelector<HTMLInputElement>("dialog input")!;
      for (const typed of [value.slice(0, 1), value]) {
        input.value = typed;
        input.dispatchEvent(new Event("input"));
      }
    };
    edit("50");
    expect(length()).toBe(50);
    button("Cancel").click();
    expect(length()).toBe(20);
    expect(chart.history.canUndo).toBe(false);
    edit("50");
    button("OK").click();
    expect(length()).toBe(50);
    chart.history.undo();
    expect(length()).toBe(20);
    expect(chart.history.canUndo).toBe(false);
  });

  it("closes settings when the host opens a state without that indicator", () => {
    const { workspace, chart, button } = openWorkspace({ chart: { indicators: ["ema"] } });
    button("Settings").click();
    const [scope] = Object.keys(chart.getState().indicators);
    chart.setState({ ...chart.getState(), indicators: { [scope!]: [] } });
    expect(workspace.element.querySelector("dialog")).toBeNull();
    expect(chart.indicators.list).toEqual([]);
  });

  it("names the candles it paints when a saved chart type is not registered", () => {
    const { workspace, chart, button } = openWorkspace();
    workspace.layout.setState({
      ...workspace.layout.getState(),
      charts: [{ ...chart.getState(), chartType: "renko" }],
    });
    workspace.layout.setSync({});
    expect(() => button("Chart type: Candles")).not.toThrow();
    const state = workspace.layout.getState();
    cleanUp();
    expect(() => openWorkspace({ state })).not.toThrow();
  });

  it("gives the tool in hand to charts that are added", () => {
    const { workspace, button } = openWorkspace();
    button("Trend line").click();
    workspace.layout.setLayout("2h");
    expect(workspace.layout.charts.map((chart) => chart.drawings.tool)).toEqual([
      "trendLine",
      "trendLine",
    ]);
  });

  it("shows the drawing modes that the host set and gives them to charts that are added", () => {
    const { workspace, button } = openWorkspace({
      onChart: ({ drawings }) => {
        drawings.magnet = "weak";
        drawings.keepTool = true;
      },
    });
    const { layout } = workspace;
    expect(() => button("Magnet: Weak")).not.toThrow();
    button("Keep drawing").click();
    const state = layout.getState();
    const charts = [...state.charts, ...state.charts];
    layout.setState({ ...state, layout: "2h", active: 1, charts });
    expect(layout.charts.map(({ drawings }) => [drawings.magnet, drawings.keepTool])).toEqual([
      ["weak", false],
      ["weak", false],
    ]);
  });

  it("hands a drawing tool to every chart and takes it back once one has used it", () => {
    const { workspace, button } = openWorkspace({ layout: "2h" });
    const tools = () => workspace.layout.charts.map((chart) => chart.drawings.tool);
    button("Trend line").click();
    expect(tools()).toEqual(["trendLine", "trendLine"]);
    workspace.layout.charts[1]!.drawings.setTool(null);
    expect(tools()).toEqual([null, null]);
  });

  it("keeps hidden drawings within reach", async () => {
    const { chart, button } = openWorkspace();
    const id = chart.drawings.add({ type: "horizontalLine", points: [{ time: 0, price: 100 }] });
    chart.drawings.select(id);
    button("Hide").click();
    expect(chart.drawings.get(id)!.hidden).toBe(true);
    expect(chart.drawings.selected).toBeNull();
    await nextFrame();
    button("Show all drawings").click();
    expect(chart.drawings.get(id)!.hidden).toBe(false);
  });

  describe("shortcuts while a button has the focus", () => {
    /** Whether the workspace used the key, so that the page around it should not. */
    const press = (target: HTMLElement, init: KeyboardEventInit) =>
      !target.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }),
      );
    const undo = { key: "z", code: "KeyZ", ctrlKey: true };

    it("work in a dialog of the host, but not in those of the workspace", () => {
      const { workspace, chart, button } = openWorkspace();
      const dialog = document.createElement("dialog");
      document.body.append(dialog);
      dialog.append(workspace.element);
      chart.indicators.add("ema");
      button("Indicators").click();
      press(button("Close dialog"), undo);
      expect(chart.indicators.list).toHaveLength(1);
      press(button("Pointer"), undo);
      dialog.remove();
      expect(chart.indicators.list).toHaveLength(0);
    });

    it("work on a Russian and on a French keyboard layout", () => {
      const { chart, button } = openWorkspace();
      for (const keys of [{ key: "я" }, { code: "KeyW" }]) {
        chart.indicators.add("ema");
        press(button("Pointer"), { ...undo, ...keys });
        expect(chart.indicators.list).toHaveLength(0);
      }
    });

    it("leave Escape to the page when there is no tool and no selection", () => {
      const { chart, button } = openWorkspace();
      const pointer = button("Pointer");
      const points = [{ time: 0, price: 100 }];
      chart.drawings.select(chart.drawings.add({ type: "horizontalLine", points }));
      expect(press(pointer, { key: "Escape" })).toBe(true);
      expect(chart.drawings.selected).toBeNull();
      button("Trend line").click();
      expect(press(pointer, { key: "Escape" })).toBe(true);
      expect(chart.drawings.tool).toBeNull();
      expect(press(pointer, { key: "Escape" })).toBe(false);
    });
  });

  describe("symbol search", () => {
    /** Every search waits until the test answers it. */
    const openSearch = async () => {
      const answers = new Map<string, (symbols: string[] | Error) => void>();
      const { workspace, chart, button } = openWorkspace({
        chart: {
          feed: {
            getBars: async () => ({ bars, hasMore: false }),
            searchSymbols: (query) =>
              new Promise((resolve, reject) =>
                answers.set(query, (found) =>
                  found instanceof Error
                    ? reject(found)
                    : resolve(found.map((symbol) => ({ symbol }))),
                ),
              ),
          },
        },
      });
      button("Change symbol: ACME").click();
      const dialog = workspace.element.querySelector("dialog")!;
      const input = dialog.querySelector("input")!;
      const answer = async (query: string, found: string[] | Error) => {
        await vi.waitFor(() => expect(answers.has(query)).toBe(true));
        answers.get(query)!(found);
        answers.delete(query);
        await nextFrame();
      };
      const type = (text: string) => {
        input.value = text;
        input.dispatchEvent(new Event("input"));
      };
      const enter = () => input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
      const note = () => dialog.querySelector('[role="status"]')!.textContent;
      return { chart, dialog, answer, type, enter, note };
    };

    it("opens the first match after Enter, however slow the feed is", async () => {
      const { chart, dialog, answer, type, enter, note } = await openSearch();
      expect(note()).toBe("Loading…");
      await answer("", ["AAA", "BBB"]);
      expect(note()).toBe("");
      type("sol");
      enter();
      await answer("sol", ["SOLUSDT"]);
      expect(chart.symbol).toBe("SOLUSDT");
      expect(dialog.isConnected).toBe(false);
    });

    it("says that nothing was found only when something was typed", async () => {
      const { answer, type, note } = await openSearch();
      await answer("", []);
      expect(note()).toBe("");
      type("sol");
      await answer("sol", []);
      expect(note()).toBe("Nothing found");
    });

    it("keeps the symbol when the dialog was closed before the feed answered", async () => {
      const { chart, dialog, answer, type, enter } = await openSearch();
      await answer("", ["AAA", "BBB"]);
      type("sol");
      enter();
      dialog.close();
      await answer("sol", ["SOLUSDT"]);
      expect(chart.symbol).toBe("ACME");
    });

    it("picks nothing when the user typed on after Enter", async () => {
      const { chart, dialog, answer, type, enter } = await openSearch();
      await answer("", ["AAA", "BBB"]);
      type("sol");
      enter();
      type("solana");
      await answer("sol", ["SOLUSDT"]);
      expect(chart.symbol).toBe("ACME");
      expect(dialog.isConnected).toBe(true);
    });

    it("searches again on Enter after a failure", async () => {
      const { chart, answer, type, enter, note } = await openSearch();
      await answer("", ["AAA"]);
      type("sol");
      await answer("sol", new Error("503"));
      expect(note()).toBe("Search failed: 503");
      enter();
      await answer("sol", ["SOLUSDT"]);
      expect(chart.symbol).toBe("SOLUSDT");
    });
  });

  it("shows only the asked parts, in the asked order", () => {
    const { workspace } = openWorkspace({
      topBar: ["history", "symbol"],
      drawingBar: false,
      legend: false,
    });
    const names = [...workspace.element.querySelectorAll("button")].map((b) => b.ariaLabel);
    expect(names).toEqual(["Undo", "Redo", "Change symbol: ACME"]);
  });

  it("leaves nothing on the page after destroy", () => {
    const { workspace } = openWorkspace({ layout: "4" });
    workspace.destroy();
    expect(document.body.childElementCount).toBe(0);
  });
});
