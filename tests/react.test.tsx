// @vitest-environment jsdom
import { act, Activity, createRef, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Chart as ChartInstance } from "../src";
import { Chart, Workspace } from "../src/react";
import type { Workspace as WorkspaceInstance } from "../src/ui";
import { useDom } from "./dom";
import { makeBars } from "./helpers";

useDom();

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

let container: HTMLElement;
let root: Root;
const render = (node: ReactNode) => act(async () => root.render(node));
const chartsOnPage = () => container.querySelectorAll(".svechka").length;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe("React chart", () => {
  const data = makeBars(300);

  it("keeps one chart through every change of props", async () => {
    const ref = createRef<ChartInstance>();
    const onReady = vi.fn();
    await render(<Chart ref={ref} symbol="BTC" data={data} onReady={onReady} />);
    const chart = ref.current;
    expect(chart?.bars).toHaveLength(300);
    await render(
      <Chart ref={ref} symbol="ETH" data={makeBars(200)} chartType="line" onReady={onReady} />,
    );
    expect(ref.current).toBe(chart);
    expect(onReady).toHaveBeenCalledExactlyOnceWith(chart);
    expect(chart?.symbol).toBe("ETH");
    expect(chart?.bars).toHaveLength(200);
    expect(chart?.settings.chartType).toBe("line");
  });

  it("does not undo the user's changes when the parent renders again", async () => {
    const ref = createRef<ChartInstance>();
    await render(<Chart ref={ref} symbol="BTC" timeframe="1d" colors={{ up: "blue" }} />);
    ref.current!.setMarket({ symbol: "ETH", timeframe: "4h" });
    ref.current!.setOptions({ colors: { up: "red" } });
    await render(
      <Chart ref={ref} symbol="BTC" timeframe="1d" colors={{ up: "blue" }} className="wide" />,
    );
    expect(ref.current!.symbol).toBe("ETH");
    expect(ref.current!.timeframe).toBe("4h");
    expect(ref.current!.settings.colors.up).toBe("red");
    expect(container.querySelector(".wide .svechka")).not.toBeNull();
  });

  it("calls the event handlers of the latest render", async () => {
    const ref = createRef<ChartInstance>();
    const [first, second, added] = [vi.fn(), vi.fn(), vi.fn()];
    await render(<Chart ref={ref} on={{ marketChange: first }} />);
    await render(<Chart ref={ref} on={{ marketChange: second, settingsChange: added }} />);
    ref.current!.setMarket({ symbol: "ETH" });
    ref.current!.setOptions({ grid: false });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledExactlyOnceWith({ symbol: "ETH", timeframe: "1d" });
    expect(added).toHaveBeenCalledOnce();
  });

  it("leaves one chart in StrictMode and none after unmounting", async () => {
    const ref = createRef<ChartInstance>();
    await render(
      <StrictMode>
        <Chart ref={ref} symbol="BTC" data={data} indicators={["ema"]} />
      </StrictMode>,
    );
    expect(chartsOnPage()).toBe(1);
    expect(container.contains(ref.current!.element)).toBe(true);
    expect(ref.current!.indicators.list).toHaveLength(1);
    await render(null);
    expect(chartsOnPage()).toBe(0);
    expect(ref.current).toBeNull();
  });

  it("comes back as the user left it after it was hidden with <Activity>", async () => {
    const ref = createRef<ChartInstance>();
    const show = (mode: "visible" | "hidden", theme: "light" | "dark") =>
      render(
        <Activity mode={mode}>
          <Chart ref={ref} symbol="BTC" data={data} theme={theme} />
        </Activity>,
      );
    await show("visible", "light");
    ref.current!.indicators.add("rsi");
    await show("hidden", "light");
    expect(chartsOnPage()).toBe(0);
    await show("visible", "dark");
    expect(ref.current!.indicators.list.map(({ type }) => type)).toEqual(["rsi"]);
    expect(ref.current!.bars).toHaveLength(300);
    expect(ref.current!.settings.theme).toBe("dark");
  });

  it("renders an empty div on the server", () => {
    expect(renderToString(<Chart symbol="BTC" data={data} className="chart" />)).toBe(
      '<div class="chart"></div>',
    );
    expect(renderToString(<Workspace style={{ height: 300 }} />)).toBe(
      '<div style="height:300px"></div>',
    );
  });
});

describe("React workspace", () => {
  const open = async (props: Parameters<typeof Workspace>[0]) => {
    const ref = createRef<WorkspaceInstance>();
    const show = (next: Parameters<typeof Workspace>[0]) =>
      render(<Workspace {...next} ref={ref} />);
    await show(props);
    return { ref, show };
  };

  it("applies changed chart options to every chart, also to those added later", async () => {
    const { ref, show } = await open({ layout: "2h", chart: { symbol: "BTC", theme: "light" } });
    const workspace = ref.current!;
    await show({ layout: "2h", chart: { symbol: "BTC", theme: "dark" } });
    expect(ref.current).toBe(workspace);
    workspace.layout.setLayout("4");
    expect(workspace.layout.charts.map((chart) => chart.settings.theme)).toEqual(
      Array(4).fill("dark"),
    );
  });

  it("opens an added chart on the market of the active one", async () => {
    const { ref, show } = await open({ chart: { symbol: "BTC" } });
    await show({ chart: { symbol: "ETH" } });
    const { layout } = ref.current!;
    layout.active.setMarket({ symbol: "SOL", timeframe: "1h" });
    layout.setLayout("2h");
    expect(layout.charts.map((chart) => `${chart.symbol} ${chart.timeframe}`)).toEqual([
      "SOL 1h",
      "SOL 1h",
    ]);
  });

  it("keeps the user's work when the toolbar changes", async () => {
    const onReady = vi.fn();
    const { ref, show } = await open({ topBar: ["symbol"], chart: { symbol: "BTC" }, onReady });
    const before = ref.current!;
    before.layout.active.setMarket({ symbol: "ETH" });
    before.layout.active.indicators.add("rsi");
    await show({ topBar: ["symbol"], chart: { symbol: "BTC" }, onReady });
    expect(ref.current).toBe(before);

    await show({ topBar: false, chart: { symbol: "BTC", theme: "dark" }, onReady });
    const after = ref.current!;
    expect(after).not.toBe(before);
    expect(onReady).toHaveBeenLastCalledWith(after);
    expect(container.contains(before.element)).toBe(false);
    expect(after.layout.active.symbol).toBe("ETH");
    expect(after.layout.active.indicators.list.map(({ type }) => type)).toEqual(["rsi"]);
    expect(after.layout.active.settings.theme).toBe("dark");
  });
});
