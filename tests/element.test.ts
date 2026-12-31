// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LayoutState } from "../src";
import { SvechkaChartElement } from "../src/element";
import { useDom } from "./dom";
import { makeBars, ManualFeed, settled } from "./helpers";

useDom();

const add = (html: string): SvechkaChartElement => {
  document.body.insertAdjacentHTML("beforeend", html);
  return document.body.lastElementChild as SvechkaChartElement;
};
afterEach(async () => {
  document.body.replaceChildren();
  await settled();
});

const activeChart = (element: SvechkaChartElement) => element.workspace!.layout.active;

describe("<svechka-chart>", () => {
  it("reads its attributes", () => {
    const element = add(
      `<svechka-chart symbol="BTC" timeframe="4h" chart-type="line" scale-mode="log" theme="dark"
        timezone="Asia/Tokyo" locale="de" layout="2h"></svechka-chart>`,
    );
    const { charts } = element.workspace!.layout;
    expect(charts).toHaveLength(2);
    expect(charts[0]!.symbol).toBe("BTC");
    expect(charts[0]!.timeframe).toBe("4h");
    expect(charts[0]!.settings).toMatchObject({
      chartType: "line",
      scaleMode: "log",
      theme: "dark",
      timezone: "Asia/Tokyo",
      locale: "de",
    });
  });

  it("applies changed attributes and properties together, in any order", async () => {
    const element = add(`<svechka-chart symbol="BTC"></svechka-chart>`);
    element.data = makeBars(300);
    const { workspace } = element;
    element.data = makeBars(200);
    element.setAttribute("symbol", "ETH");
    element.setAttribute("layout", "2v");
    await settled();
    expect(element.workspace).toBe(workspace);
    expect(activeChart(element).symbol).toBe("ETH");
    expect(activeChart(element).bars).toHaveLength(200);
    expect(workspace!.layout.charts).toHaveLength(2);
  });

  it("loads from a feed that is set right after the element is found", async () => {
    const element = add(`<svechka-chart symbol="BTC" timeframe="1h"></svechka-chart>`);
    const feed = new ManualFeed();
    element.feed = feed;
    element.options = { chart: { indicators: ["rsi"], symbol: "ignored" } };
    await settled();
    expect(feed.requests.map(({ symbol }) => symbol)).toEqual(["BTC"]);
    feed.requests[0]!.resolve({ bars: makeBars(200), hasMore: false });
    await settled();
    expect(activeChart(element).bars).toHaveLength(200);
    expect(activeChart(element).indicators.list).toHaveLength(1);
  });

  it("announces that it is ready and that its state changed", async () => {
    const element = document.createElement("svechka-chart");
    const [ready, changed] = [vi.fn(), vi.fn()];
    document.body.append(element);
    element.addEventListener("ready", ready);
    element.addEventListener("statechange", changed);
    await settled();
    expect(ready).toHaveBeenCalledOnce();
    changed.mockClear();
    activeChart(element).setMarket({ symbol: "ETH" });
    expect(changed).toHaveBeenCalled();
    expect(element.state!.charts[0]!.symbol).toBe("ETH");
  });

  it("goes on undisturbed when it is moved in the document", async () => {
    const element = add(`<svechka-chart symbol="BTC"></svechka-chart>`);
    const { workspace } = element;
    const parent = document.createElement("section");
    document.body.append(parent);
    parent.append(element);
    await settled();
    expect(element.workspace).toBe(workspace);
  });

  it("stops when it is removed and comes back as it was", async () => {
    const element = add(`<svechka-chart symbol="BTC"></svechka-chart>`);
    const destroyed = vi.fn();
    activeChart(element).on("destroy", destroyed);
    activeChart(element).setMarket({ symbol: "ETH" });
    element.remove();
    await settled();
    expect(destroyed).toHaveBeenCalledOnce();
    expect(element.workspace).toBeNull();
    expect(element.state!.charts[0]!.symbol).toBe("ETH");
    document.body.append(element);
    expect(activeChart(element).symbol).toBe("ETH");
  });

  it("restores a saved state, before or after it is on the page", async () => {
    const source = add(`<svechka-chart symbol="ETH" layout="2h"></svechka-chart>`);
    const saved = JSON.parse(JSON.stringify(source.state));
    const early = document.createElement("svechka-chart");
    early.setAttribute("symbol", "BTC");
    early.state = saved;
    document.body.append(early);
    expect(early.workspace!.layout.charts.map((chart) => chart.symbol)).toEqual(["ETH", "ETH"]);
    const late = add(`<svechka-chart symbol="BTC"></svechka-chart>`);
    await settled();
    late.state = saved;
    expect(late.workspace!.layout.charts.map((chart) => chart.symbol)).toEqual(["ETH", "ETH"]);
  });

  it("shows only the listed buttons", () => {
    const count = (html: string) => add(html).workspace!.element.querySelectorAll("button").length;
    const none = count(
      `<svechka-chart top-bar="none" drawing-bar="none" legend="none"></svechka-chart>`,
    );
    const two = count(
      `<svechka-chart top-bar="chartType  indicators" drawing-bar="none" legend="none"></svechka-chart>`,
    );
    const all = count(`<svechka-chart></svechka-chart>`);
    expect(two).toBeGreaterThan(none);
    expect(all).toBeGreaterThan(two);
  });

  it("follows what was changed while it was away from the page", async () => {
    const element = add(`<svechka-chart symbol="BTC" timeframe="1h"></svechka-chart>`);
    element.data = makeBars(300);
    activeChart(element).setMarket({ timeframe: "4h" });
    element.remove();
    await settled();
    element.setAttribute("symbol", "ETH");
    element.data = makeBars(200);
    document.body.append(element);
    expect(activeChart(element).symbol).toBe("ETH");
    expect(activeChart(element).bars).toHaveLength(200);
    expect(activeChart(element).timeframe).toBe("4h");
  });

  it("keeps what it shows when its state is set to null, also while it is away", async () => {
    const element = add(`<svechka-chart symbol="BTC"></svechka-chart>`);
    activeChart(element).setMarket({ symbol: "ETH" });
    element.state = null;
    expect(activeChart(element).symbol).toBe("ETH");
    element.remove();
    await settled();
    element.state = null;
    document.body.append(element);
    expect(activeChart(element).symbol).toBe("ETH");
  });

  const wrong = { version: 2 } as unknown as LayoutState;

  it("refuses a wrong state where it is set and shows the chart without it", () => {
    const element = document.createElement("svechka-chart");
    element.setAttribute("symbol", "BTC");
    expect(() => (element.state = wrong)).toThrow("state.version");
    document.body.append(element);
    expect(activeChart(element).symbol).toBe("BTC");
  });

  it("reports a wrong state that was set before the element was defined", () => {
    const element = document.createElement("svechka-late") as SvechkaChartElement;
    element.setAttribute("symbol", "BTC");
    element.state = wrong;
    document.body.append(element);
    const report = vi.fn((event: Event) => event.preventDefault());
    window.addEventListener("error", report, { once: true });
    customElements.define("svechka-late", class extends SvechkaChartElement {});
    expect(report).toHaveBeenCalledOnce();
    expect(activeChart(element).symbol).toBe("BTC");
  });

  it.each([
    ["timeframe", "hour", "1h"],
    ["chart-type", "candle", "line"],
    ["timezone", "Mars/Base", "Asia/Tokyo"],
    ["locale", "de_DE", "de-DE"],
  ])("recovers when a wrong %s is corrected", (name, wrong, right) => {
    const element = document.createElement("svechka-chart");
    element.setAttribute(name, wrong);
    document.body.append(element);
    expect(() => element.workspace).toThrow(`<svechka-chart ${name}="${wrong}">: use`);
    element.setAttribute(name, right);
    const { workspace } = element;
    expect(workspace).not.toBeNull();
    expect(element.shadowRoot!.querySelectorAll(".svechka")).toHaveLength(1);

    // Together with other changes, which must not get lost.
    element.setAttribute(name, wrong);
    element.setAttribute("symbol", "ETH");
    expect(() => element.workspace).toThrow(wrong);
    element.setAttribute(name, right);
    expect(element.workspace).toBe(workspace);
    expect(activeChart(element).symbol).toBe("ETH");
  });

  it("names the valid values when an attribute has a wrong one", () => {
    const element = document.createElement("svechka-chart");
    element.setAttribute("scale-mode", "logarithmic");
    document.body.append(element);
    expect(() => element.workspace).toThrow(/scale-mode="logarithmic".*linear, log/);
  });
});
