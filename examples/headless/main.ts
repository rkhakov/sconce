import { Chart, chartTypeRegistry, drawingRegistry, type Timeframe } from "svechka";
import { demoFeed } from "../shared/demo-feed";

const chart = new Chart(document.getElementById("chart")!, {
  feed: demoFeed,
  symbol: "SOLUSDT",
  timeframe: "15m",
  indicators: ["volume", "vwap"],
});
const toolbar = document.getElementById("toolbar")!;

const button = (text: string, click: () => void) => {
  const element = document.createElement("button");
  element.textContent = text;
  element.onclick = click;
  toolbar.append(element);
  return element;
};
const select = (label: string, options: readonly (readonly [string, string])[]) => {
  const element = document.createElement("select");
  element.ariaLabel = label;
  element.append(...options.map(([value, text]) => new Option(text, value)));
  toolbar.append(element);
  return element;
};

const timeframe = select(
  "Timeframe",
  ["5m", "15m", "1h", "4h", "1d"].map((value) => [value, value]),
);
timeframe.onchange = () => chart.setMarket({ timeframe: timeframe.value as Timeframe });

const chartType = select(
  "Chart type",
  chartTypeRegistry.list().map(({ type, name }) => [type, name]),
);
chartType.onchange = () => chart.setOptions({ chartType: chartType.value });

const tool = select("Drawing tool", [
  ["", "No tool"],
  // The field to type a text on the chart is a part of `Workspace`.
  ...drawingRegistry
    .list()
    .filter(({ type }) => type !== "text")
    .map(({ type, name }) => [type, name] as const),
]);
tool.onchange = () => chart.drawings.setTool(tool.value || null);

const undo = button("Undo", () => chart.history.undo());
const redo = button("Redo", () => chart.history.redo());
button("Fit", () => chart.fit());
button("Save image", () => {
  const link = document.createElement("a");
  link.href = chart.screenshot().toDataURL("image/png");
  link.download = `${chart.symbol}.png`;
  link.click();
});
const readout = toolbar.appendChild(document.createElement("output"));

// The user also changes the chart itself, so the controls read their state from it.
const refresh = () => {
  timeframe.value = chart.timeframe;
  chartType.value = chart.settings.chartType;
  tool.value = chart.drawings.tool ?? "";
  undo.disabled = !chart.history.canUndo;
  redo.disabled = !chart.history.canRedo;
};
chart.on("stateChange", refresh);
chart.on("selectionChange", refresh);
refresh();

chart.on("crosshair", (at) => {
  const { open, close } = at?.bar ?? {};
  readout.textContent =
    open === undefined || close === undefined
      ? ""
      : `Open ${chart.formatPrice(open)}, close ${chart.formatPrice(close)}`;
});
