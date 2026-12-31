import { registerChartType, registerDrawing, registerIndicator } from "svechka";
import { Workspace } from "svechka/ui";
import { demoBars, demoFeed } from "../shared/demo-feed";
import { donchian } from "./donchian";
import { hlcArea } from "./hlc-area";
import { pitchfork } from "./pitchfork";

// Before the workspace, whose options ask for two of them by name.
registerIndicator(donchian);
registerDrawing(pitchfork);
registerChartType(hlcArea);

const { layout } = new Workspace(document.getElementById("chart")!, {
  chart: {
    feed: demoFeed,
    symbol: "ACME",
    timeframe: "4h",
    chartType: "hlcArea",
    indicators: ["donchian"],
  },
});

// A plugin that throws does not stop the chart. It is reported here.
layout.active.on("error", console.error);

/** A low, a high after it and a low after that, for the three points of the fork. */
const bars = demoBars("ACME", "4h", 90);
const lowest = (from: number, to: number) =>
  bars.slice(from, to).reduce((best, bar) => (bar.low < best.low ? bar : best));
const highest = (from: number, to: number) =>
  bars.slice(from, to).reduce((best, bar) => (bar.high > best.high ? bar : best));
const [first, peak, last] = [lowest(0, 25), highest(25, 45), lowest(45, 65)];
layout.active.drawings.add({
  type: "pitchfork",
  points: [
    { time: first.time, price: first.low },
    { time: peak.time, price: peak.high },
    { time: last.time, price: last.low },
  ],
});
