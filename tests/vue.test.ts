// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  reactive,
  ref,
  shallowReactive,
  type App,
} from "vue";
import type { Chart as ChartInstance, ChartLayout, ChartOptions, Datafeed } from "../src";
import type { TopBarItem, Workspace as WorkspaceInstance, WorkspaceOptions } from "../src/ui";
import { Chart, Workspace } from "../src/vue";
import { useDom } from "./dom";
import { makeBars, settled } from "./helpers";

useDom();

class PrivateFeed implements Datafeed {
  #bars = makeBars(300);
  async getBars() {
    return { bars: this.#bars, hasMore: false };
  }
}

let container: HTMLElement;
let app: App;
beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
});
afterEach(() => {
  app.unmount();
  container.remove();
});

/** Mounts a component with props that a test can change, and returns what its template ref has. */
const mount = <O extends object>(component: typeof Chart | typeof Workspace, initial: O) => {
  const props = shallowReactive(initial);
  const exposed = ref<{ chart?: ChartInstance; workspace?: WorkspaceInstance }>();
  app = createApp(
    defineComponent(() => () => h(component as typeof Chart, { ...props, ref: exposed })),
  );
  app.mount(container);
  return { props, exposed };
};

describe("Vue chart", () => {
  it("applies changed props to the chart it already has", async () => {
    const { props, exposed } = mount<ChartOptions>(Chart, { symbol: "BTC", data: makeBars(300) });
    const { chart } = exposed.value!;
    Object.assign(props, { data: makeBars(200), symbol: "ETH", theme: "dark" });
    await nextTick();
    expect(exposed.value!.chart).toBe(chart);
    expect(chart!.symbol).toBe("ETH");
    expect(chart!.bars).toHaveLength(200);
    expect(chart!.settings.theme).toBe("dark");
  });

  it("follows a reactive object that is changed in place", async () => {
    const colors = reactive({ up: "#0000ff" });
    const { exposed } = mount<ChartOptions>(Chart, { colors });
    const seen: unknown[] = [];
    exposed.value!.chart!.on("settingsChange", ({ colors: { up } }) => seen.push(up));
    colors.up = "#ff0000";
    await nextTick();
    expect(seen.at(-1)).toBe("#ff0000");
  });

  it("does not undo the user's changes when another prop changes", async () => {
    const { props, exposed } = mount<ChartOptions>(Chart, { symbol: "BTC", timeframe: "1d" });
    exposed.value!.chart!.setMarket({ timeframe: "4h" });
    props.theme = "dark";
    await nextTick();
    expect(exposed.value!.chart!.settings.theme).toBe("dark");
    expect(exposed.value!.chart!.timeframe).toBe("4h");
  });

  it("catches up once a refused prop is corrected", async () => {
    const { props, exposed } = mount<ChartOptions>(Chart, { symbol: "BTC", data: makeBars(300) });
    const refused = vi.fn();
    app.config.errorHandler = refused;
    Object.assign(props, { symbol: "ETH", data: makeBars(200), timezone: "Mars/Base" });
    await nextTick();
    expect(refused).toHaveBeenCalledOnce();
    props.timezone = "Asia/Tokyo";
    await nextTick();
    const { symbol, bars, settings } = exposed.value!.chart!;
    expect([symbol, bars.length, settings.timezone]).toEqual(["ETH", 200, "Asia/Tokyo"]);
  });

  it("loads from a feed with private fields in a reactive object", async () => {
    const options = reactive({ symbol: "BTC", feed: new PrivateFeed() });
    const { exposed } = mount<ChartOptions>(Chart, options);
    await settled();
    expect(exposed.value!.chart!.bars).toHaveLength(300);
  });

  it("leaves on what is on by default", () => {
    const { exposed } = mount<ChartOptions>(Chart, {});
    const { grid, lastPriceLine, wheelZoom } = exposed.value!.chart!.settings;
    expect({ grid, lastPriceLine, wheelZoom }).toEqual({
      grid: true,
      lastPriceLine: true,
      wheelZoom: true,
    });
  });

  it("understands <Chart grid> as true", async () => {
    const { props, exposed } = mount<Record<string, unknown>>(Chart, { grid: false });
    expect(exposed.value!.chart!.settings.grid).toBe(false);
    props.grid = "";
    await nextTick();
    expect(exposed.value!.chart!.settings.grid).toBe(true);
  });

  it("emits chart events and ready", () => {
    const [onReady, onMarketChange] = [vi.fn(), vi.fn()];
    const { exposed } = mount(Chart, { onReady, onMarketChange });
    const chart = exposed.value!.chart!;
    expect(onReady).toHaveBeenCalledExactlyOnceWith(chart);
    chart.setMarket({ symbol: "ETH" });
    expect(onMarketChange).toHaveBeenCalledExactlyOnceWith({ symbol: "ETH", timeframe: "1d" });
  });

  it("gives an instance that works from reactive state", () => {
    const kept = ref<ChartInstance>();
    mount(Chart, { onReady: (chart: ChartInstance) => (kept.value = chart) });
    kept.value!.setMarket({ symbol: "ETH" });
    expect(kept.value!.symbol).toBe("ETH");
  });

  it("removes the chart with the component", () => {
    const onDestroy = vi.fn();
    mount(Chart, { onDestroy });
    expect(container.querySelectorAll(".svechka")).toHaveLength(1);
    app.unmount();
    expect(onDestroy).toHaveBeenCalledOnce();
    expect(container.querySelectorAll(".svechka")).toHaveLength(0);
  });
});

describe("Vue workspace", () => {
  it("shows its bars unless they are turned off", () => {
    mount<WorkspaceOptions>(Workspace, {});
    const withBars = container.querySelectorAll("button").length;
    app.unmount();
    mount<WorkspaceOptions>(Workspace, { topBar: false, drawingBar: false });
    expect(container.querySelectorAll("button").length).toBeLessThan(withBars);
  });

  it("applies changed chart options to every chart", async () => {
    const { props, exposed } = mount<WorkspaceOptions>(Workspace, {
      layout: "2h",
      chart: { symbol: "BTC" },
    });
    props.chart = { symbol: "ETH" };
    await nextTick();
    const { layout } = exposed.value!.workspace!;
    expect(layout.charts.map((chart) => chart.symbol)).toEqual(["ETH", "ETH"]);
  });

  it("follows a reactive object that is changed in place", async () => {
    const chart = reactive<ChartOptions>({ symbol: "BTC" });
    const topBar = reactive<TopBarItem[]>(["symbol"]);
    const { exposed } = mount<WorkspaceOptions>(Workspace, { chart, topBar });
    chart.symbol = "ETH";
    await nextTick();
    expect(exposed.value!.workspace!.layout.active.symbol).toBe("ETH");
    const buttons = container.querySelectorAll("button").length;
    topBar.push("indicators", "screenshot");
    await nextTick();
    expect(container.querySelectorAll("button").length).toBeGreaterThan(buttons);
  });

  it("loads from a feed with private fields in a reactive object", async () => {
    const chart = reactive({ symbol: "BTC", feed: new PrivateFeed() });
    const { exposed } = mount<WorkspaceOptions>(Workspace, { chart });
    await settled();
    expect(exposed.value!.workspace!.layout.active.bars).toHaveLength(300);
  });

  it("gives a layout and charts that work from reactive state", () => {
    const { exposed } = mount<WorkspaceOptions>(Workspace, { layout: "2h" });
    const layout = ref<ChartLayout>();
    const chart = ref<ChartInstance>();
    layout.value = exposed.value!.workspace!.layout;
    chart.value = exposed.value!.workspace!.layout.charts[1]!;
    layout.value.setActive(1);
    chart.value.setMarket({ symbol: "ETH" });
    expect(layout.value.active.symbol).toBe("ETH");
  });
});
