import type { Chart, ChartEvents } from "./chart/chart";
import { defaultSettings, type ChartOptions, type ChartSettings } from "./chart/options";
import type { LayoutState } from "./layout/layout";
import type { WorkspaceOptions } from "./ui/types";
import { Workspace } from "./ui/workspace";

const isPlain = (value: unknown): value is object =>
  Array.isArray(value) || (!!value && Object.getPrototypeOf(value) === Object.prototype);

/** Also true for lists and plain objects with the same entries: options are often written inline. */
const same = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true;
  if (!isPlain(a) || !isPlain(b)) return false;
  // By key: a saved state has its colors in another order than the host.
  const [left, right] = [Object.entries(a), new Map<string, unknown>(Object.entries(b))];
  return (
    left.length === right.size && left.every(([key, entry]) => Object.is(entry, right.get(key)))
  );
};

/**
 * Applies what changed between two option objects and nothing else, so what the user changed in the
 * meantime stays. A setting that was removed goes back to its default; a removed symbol or timeframe
 * leaves the chart where it is.
 *
 * `chartTypeOptions`, `indicators`, `drawingScope`, `indicatorScope` and `state` only matter when a
 * chart is created and are ignored here. `data` and `markers` count as changed when the array is
 * another one: pass a new array for new bars and the same one otherwise.
 */
export const updateChart = (chart: Chart, previous: ChartOptions, next: ChartOptions): void => {
  const changed = (key: keyof ChartOptions) => !same(previous[key], next[key]);

  const defaults = defaultSettings();
  const settings = (Object.keys(defaults) as (keyof ChartSettings)[]).filter(changed);
  chart.setOptions(Object.fromEntries(settings.map((key) => [key, next[key] ?? defaults[key]])));

  const feedChanged = changed("feed");
  // Otherwise the old feed would be asked for the new market.
  if (feedChanged) chart.setFeed(null);
  chart.setMarket({
    symbol: changed("symbol") ? next.symbol : undefined,
    timeframe: changed("timeframe") ? next.timeframe : undefined,
  });
  if (feedChanged) chart.setFeed(next.feed ?? null);
  // After the market, which empties a chart without a feed.
  if (!next.feed && (feedChanged || next.data !== previous.data)) {
    if (next.data) chart.setData(next.data);
    else chart.reload();
  }

  if (next.markers !== previous.markers) chart.setMarkers(next.markers ?? []);
  for (const id of Object.keys({ ...previous.overlays, ...next.overlays })) {
    const overlay = next.overlays?.[id];
    if (overlay !== previous.overlays?.[id]) chart.setOverlay(id, overlay ?? null);
  }
};

/**
 * A copy down to what `updateChart` compares. Vue and Svelte apps change reactive objects in place:
 * making the copy subscribes to all of it, and the next copy differs from this one.
 */
export const copyChartOptions = (options: ChartOptions): ChartOptions => {
  const { colors, priceFormat, overlays } = options;
  return {
    ...options,
    ...(colors && { colors: { ...colors } }),
    ...(priceFormat && { priceFormat: { ...priceFormat } }),
    ...(overlays && { overlays: { ...overlays } }),
  };
};

/** Like `copyChartOptions`. */
export const copyWorkspaceOptions = (options: WorkspaceOptions): WorkspaceOptions => {
  const { chart, topBar } = options;
  return {
    ...options,
    ...(chart && { chart: copyChartOptions(chart) }),
    ...(topBar && { topBar: [...topBar] }),
  };
};

/** Handlers by event name, as the `on` property of the React and Svelte charts takes them. */
export type ChartEventHandlers = {
  [K in keyof ChartEvents]?: (payload: ChartEvents[K]) => void;
};

export const CHART_EVENTS = Object.keys({
  crosshair: 0,
  rangeChange: 0,
  marketChange: 0,
  symbolInfoChange: 0,
  statusChange: 0,
  barsChange: 0,
  indicatorsChange: 0,
  drawingsChange: 0,
  selectionChange: 0,
  settingsChange: 0,
  panesChange: 0,
  stateChange: 0,
  click: 0,
  doubleClick: 0,
  markerClick: 0,
  error: 0,
  destroy: 0,
} satisfies Record<keyof ChartEvents, 0>) as (keyof ChartEvents)[];

/** Calls whatever handler `handlers` returns at that moment, so it can change without resubscribing. */
export const forwardEvents = (
  chart: Chart,
  handlers: () => ChartEventHandlers | undefined,
): void => {
  const forward = <K extends keyof ChartEvents>(event: K) =>
    chart.on(event, (payload) => handlers()?.[event]?.(payload));
  CHART_EVENTS.forEach(forward);
};

/** The interface around the charts is built from these once. New values need a new workspace. */
const FIXED = ["messages", "topBar", "drawingBar", "legend"] as const;

/** A workspace in a framework component. */
export interface MountedWorkspace {
  /**
   * Applies changed options. `layout` changes the grid and `chart` every chart in it. Another
   * `messages`, `topBar`, `drawingBar` or `legend` builds a new workspace with the state of the old
   * one. The other options only matter at the start.
   */
  update(options: WorkspaceOptions): void;
  /** Returns the last state, for a component that may come back. */
  destroy(): LayoutState;
}

/**
 * `onReady` gets the workspace at the end of the first `update`, and again each time `update` had to
 * build a new one. So a component that comes back can open with its old options and their state, and
 * the workspace that the host gets follows the new ones already.
 */
export const mountWorkspace = (
  container: HTMLElement,
  first: WorkspaceOptions,
  onReady: (workspace: Workspace) => void,
): MountedWorkspace => {
  /** What the charts have. */
  let options = first;
  /** The one that `onReady` got. */
  let known: Workspace | null = null;
  const open = (start: WorkspaceOptions): Workspace => {
    const { chart: initial = {}, onChart } = start;
    return new Workspace(container, {
      ...start,
      onChart: (chart) => {
        // The layout gives a chart that is added later the options of the start. Its market comes
        // from the active chart. One that comes back with a state keeps what its user chose.
        const { symbol, timeframe } = initial;
        const defaults = defaultSettings();
        const chosen = (["chartType", "scaleMode", "colors"] as const)
          .filter((key) => !same(chart.settings[key], initial[key] ?? defaults[key]))
          .map((key) => [key, initial[key]]);
        updateChart(chart, initial, {
          ...options.chart,
          symbol,
          timeframe,
          ...Object.fromEntries(chosen),
        });
        return onChart?.(chart);
      },
    });
  };
  const close = (): LayoutState => {
    const state = workspace.layout.getState();
    workspace.destroy();
    return state;
  };
  let workspace = open(first);
  return {
    update(next) {
      const outdated = FIXED.some((key) => !same(options[key], next[key]));
      if (next.layout && next.layout !== options.layout) workspace.layout.setLayout(next.layout);
      for (const chart of workspace.layout.charts)
        updateChart(chart, options.chart ?? {}, next.chart ?? {});
      // Not earlier: when the charts refuse an option, the next update brings the others again.
      options = next;
      if (outdated) workspace = open({ ...next, state: close() });
      if (workspace !== known) onReady((known = workspace));
    },
    destroy: close,
  };
};
