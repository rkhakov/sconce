import { Workspace } from "svechka/ui";
import { demoFeed } from "../shared/demo-feed";

new Workspace(document.getElementById("chart")!, {
  chart: {
    feed: demoFeed,
    symbol: "BTCUSDT",
    timeframe: "1h",
    indicators: ["volume", "ema", { type: "ema", params: { length: 50 } }, "rsi"],
  },
});
