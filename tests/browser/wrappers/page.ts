import {
  defineIndicator,
  registerIndicator,
  sourceValues,
  type Chart,
  type ChartOptions,
} from "svechka";
import type { Workspace } from "svechka/ui";
import { demoFeed } from "../../../examples/shared/demo-feed";

/** What every page of this folder offers to the test, whatever framework it uses. */
declare global {
  interface Window {
    chart?: Chart | null | undefined;
    workspace?: Workspace | null | undefined;
    /** Changes props the way an app would. */
    change: (options: ChartOptions) => void;
  }
}

/** Fails to open on a wrapper that has registries of its own instead of those of `svechka`. */
registerIndicator(
  defineIndicator({
    type: "typicalPrice",
    name: "Typical price",
    shortName: "TP",
    placement: "overlay",
    params: {},
    plots: [{ kind: "line", id: "price", label: "Price", color: "series2" }],
    compute: (bars) => ({ price: sourceValues(bars, "hlc3") }),
  }),
);

export const start: ChartOptions = {
  symbol: "BTCUSDT",
  timeframe: "1h",
  theme: "light",
  feed: demoFeed,
  indicators: ["typicalPrice"],
};
