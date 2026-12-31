import { Chart, type CrosshairEvent } from "../chart/chart";
import type { ChartOptions } from "../chart/options";
import { countSteps } from "../data/timeframe";
import { Emitter } from "../emitter";
import { boolean, number, object, oneOf, array, StateError, parseChartState } from "../state/parse";
import type { ChartState } from "../state/types";
import { adoptStyles } from "../styles";
import { tokenValue } from "../view/theme";

/** Grids, written as CSS `grid-template-areas`. Each letter is one chart. */
export const LAYOUTS = {
  "1": ["a"],
  "2h": ["a b"],
  "2v": ["a", "b"],
  "3h": ["a b c"],
  "3v": ["a", "b", "c"],
  "3l": ["a b", "a c"],
  "3t": ["a a", "b c"],
  "4": ["a b", "c d"],
  "6": ["a b c", "d e f"],
  "8": ["a b c d", "e f g h"],
  "9": ["a b c", "d e f", "g h i"],
} as const satisfies Record<string, readonly string[]>;

export type LayoutId = keyof typeof LAYOUTS;

export const LAYOUT_IDS = Object.keys(LAYOUTS) as LayoutId[];

const cellNames = (layout: LayoutId): string[] => [
  ...new Set(LAYOUTS[layout].flatMap((row) => row.split(" "))),
];

/** What the charts of a layout share. */
export interface SyncOptions {
  crosshair: boolean;
  /**
   * Charts with the same timeframe show the same range. The others keep their zoom and end at the
   * same time, unless it is more than 10,000 bars before the ones they have.
   */
  time: boolean;
  symbol: boolean;
  timeframe: boolean;
}

/** Following a weekly chart into the past must not make a minute chart load years of bars. */
const SYNC_REACH = 10_000;

const NO_SYNC: SyncOptions = { crosshair: false, time: false, symbol: false, timeframe: false };

export interface LayoutState {
  version: 1;
  layout: LayoutId;
  /** Index of the chart that toolbars act on. */
  active: number;
  /** The active chart fills the whole layout. */
  maximized: boolean;
  sync: SyncOptions;
  /** May hold more charts than the layout shows: they come back when the layout grows again. */
  charts: ChartState[];
}

export interface LayoutOptions {
  layout?: LayoutId;
  sync?: Partial<SyncOptions>;
  /** Options every chart starts with, such as the feed and the locale. */
  chart?: ChartOptions;
  /** Options per chart, in reading order. They win over `chart`. */
  charts?: readonly ChartOptions[];
  /** Runs for every chart the layout creates. The returned function runs when it goes away. */
  onChart?: (chart: Chart) => (() => void) | void;
  /** A state from `getState`, or its JSON. Wins over `layout`, `sync` and `charts`. */
  state?: LayoutState;
}

export interface LayoutEvents {
  /** Another chart became active. */
  activeChange: Chart;
  /** Charts were added or removed. */
  chartsChange: readonly Chart[];
  /** The grid, the maximized chart or the synchronization changed. */
  layoutChange: null;
  /** `getState` would now return something new. See `persist`. */
  stateChange: null;
  destroy: null;
}

interface Cell {
  element: HTMLElement;
  chart: Chart;
  dispose: () => void;
}

const STYLES = `
.svechka-layout {
  display: grid;
  gap: 1px;
  width: 100%;
  height: 100%;
  background: ${tokenValue("border")};
}
.svechka-cell { position: relative; min-width: 0; min-height: 0; overflow: hidden; }
.svechka-layout[data-many] > .svechka-cell[data-active]::after {
  content: "";
  position: absolute;
  inset: 0;
  border: 1px solid ${tokenValue("accent")};
  pointer-events: none;
}
.svechka-layout[data-maximized] > .svechka-cell:not([data-active]) { display: none; }
.svechka-layout[data-maximized] > .svechka-cell[data-active] { grid-area: 1 / 1 / -1 / -1 !important; }
`;

/** Checks a saved layout from storage or a file. Throws `StateError` when it is not one. */
export const parseLayoutState = (value: unknown): LayoutState => {
  const source = object(value, "state");
  if (source.version !== 1) throw new StateError("state.version", "1");
  const sync = object(source.sync, "state.sync");
  const layout = oneOf(source.layout, LAYOUT_IDS, "state.layout");
  const active = number(source.active, "state.active");
  if (!Number.isInteger(active) || active < 0 || active >= cellNames(layout).length)
    throw new StateError("state.active", "the index of a chart in the layout");
  return {
    version: 1,
    layout,
    active,
    maximized: boolean(source.maximized, "state.maximized"),
    sync: {
      crosshair: boolean(sync.crosshair, "state.sync.crosshair"),
      time: boolean(sync.time, "state.sync.time"),
      symbol: boolean(sync.symbol, "state.sync.symbol"),
      timeframe: boolean(sync.timeframe, "state.sync.timeframe"),
    },
    charts: array(source.charts, "state.charts").map((chart, i) =>
      parseChartState(chart, `state.charts[${i}]`),
    ),
  };
};

/** Several charts in a grid, each with its own symbol and timeframe. */
export class ChartLayout {
  readonly element: HTMLElement;
  readonly #events = new Emitter<LayoutEvents>();
  readonly #options: LayoutOptions;
  #cells: Cell[] = [];
  /** States of charts that the current grid has no room for, by index. */
  #parked: ChartState[] = [];
  #layout: LayoutId;
  #active = 0;
  #maximized = false;
  #sync: SyncOptions;
  /** The chart in use. Only it moves the others; a chart that is loading does not. */
  #driver: Chart | null = null;
  #syncing = false;

  constructor(container: HTMLElement, options: LayoutOptions = {}) {
    this.#options = options;
    const state = options.state && parseLayoutState(options.state);
    this.element = container.ownerDocument.createElement("div");
    this.element.className = "svechka-layout";
    container.append(this.element);
    adoptStyles(this.element, STYLES);
    this.#layout = state?.layout ?? options.layout ?? "1";
    this.#sync = state?.sync ?? { ...NO_SYNC, ...options.sync };
    this.#maximized = state?.maximized ?? false;
    this.#parked = state?.charts ?? [];
    try {
      this.#arrange(state?.active ?? 0);
    } catch (cause) {
      // One chart was refused, and the ones before it already listen to their feed.
      this.destroy();
      throw cause;
    }
  }

  on<K extends keyof LayoutEvents>(
    event: K,
    listener: (payload: LayoutEvents[K]) => void,
  ): () => void {
    return this.#events.on(event, listener);
  }

  /** The charts on screen, in reading order. */
  get charts(): readonly Chart[] {
    return this.#cells.map((cell) => cell.chart);
  }

  /** The chart that toolbars act on: the last one clicked. */
  get active(): Chart {
    return this.#cells[this.#active]!.chart;
  }

  setActive(target: number | Chart): void {
    const index =
      typeof target === "number"
        ? Math.min(Math.max(0, target), this.#cells.length - 1)
        : this.#cells.findIndex((cell) => cell.chart === target);
    if (index < 0) throw new Error("That chart is not part of this layout");
    const changed = index !== this.#active;
    this.#active = index;
    this.#driver = this.active;
    this.#cells.forEach((cell, i) => cell.element.toggleAttribute("data-active", i === index));
    if (!changed) return;
    this.#events.emit("activeChange", this.active);
    this.#events.emit("stateChange", null);
  }

  get layout(): LayoutId {
    return this.#layout;
  }

  /** Changes the grid. Charts that no longer fit are remembered and return with a larger grid. */
  setLayout(layout: LayoutId): void {
    if (layout === this.#layout) return;
    const { symbol, timeframe } = this.active;
    // Charts that come back missed what the others changed to.
    const market = {
      ...(this.#sync.symbol && { symbol }),
      ...(this.#sync.timeframe && { timeframe }),
    };
    this.#parked = this.getState().charts.map((chart) => ({ ...chart, ...market }));
    this.#layout = layout;
    this.#maximized = false;
    this.#arrange(this.#active);
    this.#changed();
  }

  /** Whether the active chart covers the others. */
  get maximized(): boolean {
    return this.#maximized;
  }

  /** Lets one chart fill the layout, or null to show them all again. */
  maximize(target: number | Chart | null): void {
    if (target !== null) this.setActive(target);
    this.#maximized = target !== null && this.#cells.length > 1;
    this.#style();
    this.#changed();
  }

  get sync(): Readonly<SyncOptions> {
    return this.#sync;
  }

  /** Turning something on brings the other charts in line with the active one. */
  setSync(patch: Partial<SyncOptions>): void {
    this.#sync = { ...this.#sync, ...patch };
    if (!this.#sync.crosshair) for (const chart of this.charts) chart.setCrosshair(null);
    this.#driver = this.active;
    this.#syncMarket(this.active);
    this.#syncRange(this.active);
    this.#changed();
  }

  getState(): LayoutState {
    return {
      version: 1,
      layout: this.#layout,
      active: this.#active,
      maximized: this.#maximized,
      sync: this.#sync,
      charts: [
        ...this.charts.map((chart) => chart.getState()),
        ...this.#parked.slice(this.#cells.length),
      ],
    };
  }

  /** Restores a state from `getState` or parsed JSON. Throws `StateError` when it is not valid. */
  setState(input: unknown): void {
    const state = parseLayoutState(input);
    this.#sync = NO_SYNC;
    this.#layout = state.layout;
    this.#maximized = state.maximized;
    this.#parked = state.charts;
    const kept = this.#cells.length;
    this.#arrange(state.active);
    this.#cells.slice(0, kept).forEach((cell, i) => {
      const chart = state.charts[i];
      if (chart) cell.chart.setState(chart);
    });
    this.#sync = state.sync;
    this.#changed();
  }

  destroy(): void {
    for (const cell of this.#cells) this.#remove(cell);
    this.#cells = [];
    this.element.remove();
    this.#events.emit("destroy", null);
    this.#events.clear();
  }

  #changed(): void {
    this.#events.emit("layoutChange", null);
    this.#events.emit("stateChange", null);
  }

  /** Creates and removes charts until there is one per cell of the grid. */
  #arrange(active: number): void {
    const names = cellNames(this.#layout);
    const before = this.#cells.length;
    const surplus = this.#cells.splice(names.length);
    while (this.#cells.length < names.length) this.#cells.push(this.#create(this.#cells.length));
    this.#cells.forEach((cell, i) => (cell.element.style.gridArea = names[i]!));
    this.#style();
    this.setActive(active);
    for (const cell of surplus) this.#remove(cell);
    if (before !== names.length) this.#events.emit("chartsChange", this.charts);
  }

  #style(): void {
    const rows: readonly string[] = LAYOUTS[this.#layout];
    const { style } = this.element;
    style.gridTemplateAreas = rows.map((row) => `"${row}"`).join(" ");
    style.gridTemplateColumns = `repeat(${rows[0]!.split(" ").length}, minmax(0, 1fr))`;
    style.gridTemplateRows = `repeat(${rows.length}, minmax(0, 1fr))`;
    this.element.toggleAttribute("data-many", this.#cells.length > 1);
    this.element.toggleAttribute("data-maximized", this.#maximized);
  }

  #create(index: number): Cell {
    const element = this.element.ownerDocument.createElement("div");
    element.className = "svechka-cell";
    this.element.append(element);
    const { chart: shared, charts = [], onChart } = this.#options;
    const state = this.#parked[index];
    // A cell that nothing was said about opens on the market of the active chart.
    const market = this.#cells.length
      ? { symbol: this.active.symbol, timeframe: this.active.timeframe }
      : {};
    const chart = new Chart(element, {
      ...shared,
      ...market,
      ...charts[index],
      ...(state ? { state } : {}),
    });
    const activate = () => this.setActive(chart);
    const drive = () => (this.#driver = chart);
    element.addEventListener("pointerdown", activate, { capture: true });
    element.addEventListener("focusin", activate);
    // Before the chart itself handles the key or the wheel and moves.
    for (const event of ["pointerenter", "wheel", "keydown"])
      element.addEventListener(event, drive, { capture: true });
    const stop = [
      chart.on("crosshair", (at) => this.#syncCrosshair(chart, at)),
      chart.on("rangeChange", () => this.#syncRange(chart)),
      chart.on("marketChange", () => this.#syncMarket(chart)),
      // One that had nothing to show yet catches up.
      chart.on("statusChange", ({ kind }) => {
        if (kind === "ready" && this.#driver) this.#syncRange(this.#driver);
      }),
      chart.on("stateChange", () => this.#events.emit("stateChange", null)),
    ];
    const detach = onChart?.(chart);
    return {
      element,
      chart,
      dispose: () => {
        for (const off of stop) off();
        detach?.();
      },
    };
  }

  #remove(cell: Cell): void {
    cell.dispose();
    cell.chart.destroy();
    cell.element.remove();
  }

  /** Runs `apply` on every other chart. Changes it causes are not synchronized back. */
  #broadcast(source: Chart, apply: (chart: Chart) => void): void {
    if (this.#syncing) return;
    this.#syncing = true;
    try {
      for (const chart of this.charts) if (chart !== source) apply(chart);
    } finally {
      this.#syncing = false;
    }
  }

  #syncCrosshair(source: Chart, at: CrosshairEvent | null): void {
    if (!this.#sync.crosshair) return;
    this.#broadcast(source, (chart) => {
      const comparable = at?.pane === "main" && chart.symbol === source.symbol;
      chart.setCrosshair(
        at && { time: at.time, ...(comparable && at.price !== null ? { price: at.price } : {}) },
      );
    });
  }

  #syncRange(source: Chart): void {
    if (!this.#sync.time || source !== this.#driver) return;
    const range = source.getVisibleRange();
    if (!range) return;
    this.#broadcast(source, (chart) => {
      const first = chart.bars[0];
      if (!first || countSteps(first.time, range.to, chart.timeframe, "UTC") < -SYNC_REACH) return;
      if (chart.timeframe === source.timeframe) chart.setVisibleRange(range);
      // The few empty days after the last daily bar would be thousands of empty minutes.
      else if (range.to > chart.bars.at(-1)!.time) chart.scrollToEnd();
      else chart.scrollTo(range.to, "right");
    });
  }

  #syncMarket(source: Chart): void {
    const { symbol, timeframe } = this.#sync;
    if (!symbol && !timeframe) return;
    this.#broadcast(source, (chart) =>
      chart.setMarket({
        symbol: symbol ? source.symbol : undefined,
        timeframe: timeframe ? source.timeframe : undefined,
      }),
    );
  }
}
