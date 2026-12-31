import type { SyncOptions } from "svechka";
import { Workspace } from "svechka/ui";
import { demoFeed } from "../shared/demo-feed";

const { layout } = new Workspace(document.getElementById("chart")!, {
  layout: "4",
  sync: { crosshair: true },
  chart: { feed: demoFeed, timeframe: "1h", indicators: ["volume"] },
  charts: [
    { symbol: "BTCUSDT" },
    { symbol: "ETHUSDT", chartType: "area" },
    { symbol: "BTCUSDT", timeframe: "1d", chartType: "hollowCandles" },
    { symbol: "XAUUSD", timeframe: "15m", chartType: "line" },
  ],
});

const controls = document.getElementById("controls")!;

const SYNC: Record<keyof SyncOptions, string> = {
  crosshair: "Crosshair",
  time: "Time range",
  symbol: "Symbol",
  timeframe: "Timeframe",
};
const switches = (Object.keys(SYNC) as (keyof SyncOptions)[]).map((key) => {
  const input = document.createElement("input");
  input.type = "checkbox";
  input.onchange = () => layout.setSync({ [key]: input.checked });
  const label = document.createElement("label");
  label.append(input, SYNC[key]);
  controls.append(label);
  return { key, input };
});

const maximize = document.createElement("button");
maximize.onclick = () => layout.maximize(layout.maximized ? null : layout.active);
controls.append(maximize);

// The layout menu of the top bar changes the same things, and a click makes another chart active.
const refresh = () => {
  for (const { key, input } of switches) input.checked = layout.sync[key];
  maximize.textContent = layout.maximized
    ? "Show all charts"
    : `Maximize ${layout.active.symbol} ${layout.active.timeframe}`;
};
layout.on("stateChange", refresh);
refresh();
