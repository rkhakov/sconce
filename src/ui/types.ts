import type { LayoutOptions } from "../layout/layout";
import type { Timeframe } from "../types";
import type { Messages } from "./messages";

export const TOP_BAR_ITEMS = [
  "symbol",
  "timeframe",
  "chartType",
  "indicators",
  "scale",
  "history",
  "layout",
  "state",
  "screenshot",
  "fullscreen",
] as const;

/** `history` is undo and redo; `layout` the grid and what its charts share; `state` export and import. */
export type TopBarItem = (typeof TOP_BAR_ITEMS)[number];

export interface WorkspaceOptions extends LayoutOptions {
  /** Buttons of the top bar, in this order. False or an empty list leaves the bar out. */
  topBar?: readonly TopBarItem[] | false;
  /** Drawing tools along the left edge. Default: true. */
  drawingBar?: boolean;
  /** Prices and indicator values in the corner of each chart. Default: true. */
  legend?: boolean;
  /** Timeframes on offer for symbols that do not list their own. */
  timeframes?: readonly Timeframe[];
  /** Translations of the interface, for example `ru`. Default: English. */
  messages?: Messages;
}
