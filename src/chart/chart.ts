import { chartTypeRegistry } from "../chart-types/registry";
import type { ChartTypeDefinition } from "../chart-types/types";
import { Market, toError, type BarsChange, type MarketStatus } from "../data/market";
import { logicalOfTime, timeOfLogical } from "../data/time-index";
import { isIntraday, parseTimeframe } from "../data/timeframe";
import { DrawingManager, type DrawingSelection } from "../drawings/manager";
import type { Drawing, PaneView } from "../drawings/types";
import { Emitter } from "../emitter";
import { parseFieldValues, type FieldValue } from "../fields";
import { createIndicator, IndicatorManager } from "../indicators/manager";
import type { Marker } from "../paint/markers";
import { ChartDocument } from "../state/document";
import { parseChartState } from "../state/parse";
import { scopeKey } from "../state/scope";
import type { ChartState, IndicatorState } from "../state/types";
import { adoptCoreStyles } from "../styles";
import type { Bar, BarInput, Datafeed, SymbolInfo, Timeframe, TimeRange } from "../types";
import { formatCompact, formatPrice, inferPriceFormat } from "../view/format";
import { pageColor, readTheme, THEME_TOKENS } from "../view/theme";
import { tickWeights } from "../view/time-ticks";
import { Interaction, type InteractionHost } from "./interaction";
import { checkSettings, defaultSettings, type ChartOptions, type ChartSettings } from "./options";
import {
  autoscale,
  crosshairLine,
  paintBase,
  paintTop,
  type CrosshairState,
  type Overlay,
  type Scene,
} from "./render";
import { ChartView } from "./view";

export interface CrosshairEvent {
  time: number;
  /** The bar under the crosshair, as painted. Null past the ends of the data. */
  bar: Bar | null;
  /** Null when the crosshair was set by time only. */
  price: number | null;
  /** `"main"` or an indicator id. */
  pane: string | null;
}

/** Vertical position of a pane inside `chart.element`, in CSS pixels. */
export interface PaneLayout {
  id: string;
  top: number;
  height: number;
}

export interface ChartEvents {
  /** The pointer moved, or null when it left. */
  crosshair: CrosshairEvent | null;
  /** The visible time range moved or changed size. */
  rangeChange: TimeRange;
  marketChange: { symbol: string; timeframe: Timeframe };
  /** The feed described the symbol: its name, price format and timeframes. */
  symbolInfoChange: SymbolInfo;
  statusChange: MarketStatus;
  /** Bars were loaded, replaced or updated. Fast live ticks are merged when recomputing is slow. */
  barsChange: readonly Bar[];
  indicatorsChange: readonly IndicatorState[];
  drawingsChange: readonly Drawing[];
  /** Another drawing was selected, or another tool was picked up. */
  selectionChange: DrawingSelection;
  settingsChange: Readonly<ChartSettings>;
  panesChange: readonly PaneLayout[];
  /**
   * `getState` would now return something new. Fires often during a drag; see `persist`. A zoom
   * made by code is told together with the next change.
   */
  stateChange: null;
  click: CrosshairEvent;
  /** Double click on the plot, with the id of the drawing under it. */
  doubleClick: { drawing: string | null };
  markerClick: { id: string };
  /** A feed or a plugin failed. The chart goes on with what it has. */
  error: Error;
  destroy: null;
}

/** Ask for older bars when fewer than this many are left of the view. */
const PAGING_MARGIN = 100;

/** A view request may load this many older bars. A range from 1970 must not load all of history. */
const PAGING_REACH = 50_000;

/**
 * Zooming out loads no older bars while this many are in view, about 7 for each pixel. Every page lets
 * the user zoom out a little further, which would ask for the next one without end.
 */
const PAGING_VIEW = 10_000;

/**
 * Showing a live tick may take this many milliseconds. When it takes longer, as with many indicators
 * on 100,000 bars or on a machine without a GPU, ticks are merged so that it uses a fifth of the time.
 */
const TICK_BUDGET = 8;

/** The view keeps what it is given, so that every later update would trip over a wrong number. */
const checkFinite = (method: string, ...values: readonly number[]): void => {
  for (const value of values)
    if (!Number.isFinite(value))
      throw new RangeError(`${method} needs a finite number, got ${value}`);
};

/** A change of view that was asked for from outside. */
interface ViewRequest {
  apply(view: ChartView): void;
  /** Time that has to be loaded, or Infinity when any bars will do. */
  from: number;
}

/**
 * One chart: price series, indicators, drawings, crosshair and axes on a canvas, without any
 * buttons. Everything the default UI does goes through this class.
 */
export class Chart {
  /** Root element. Position custom HTML inside it. */
  readonly element: HTMLElement;
  readonly indicators: IndicatorManager;
  readonly drawings: DrawingManager;
  /** Undo and redo for drawings and indicators. `begin` … `commit` groups edits into one step. */
  readonly history: Pick<
    ChartDocument,
    "undo" | "redo" | "canUndo" | "canRedo" | "begin" | "commit" | "cancel"
  >;

  readonly #events = new Emitter<ChartEvents>();
  readonly #view: ChartView;
  readonly #market: Market;
  readonly #document: ChartDocument;
  readonly #interaction: Interaction;
  readonly #surface: HTMLElement;
  readonly #probe: HTMLElement;
  readonly #base: HTMLCanvasElement;
  readonly #top: HTMLCanvasElement;
  readonly #resizeObserver: ResizeObserver;
  readonly #themeObserver: MutationObserver;
  readonly #abort = new AbortController();
  readonly #overlays: Map<string, Overlay>;
  readonly #scopes: {
    drawings: NonNullable<ChartOptions["drawingScope"]>;
    indicators: NonNullable<ChartOptions["indicatorScope"]>;
  };
  readonly #startIndicators: readonly IndicatorState[];
  /** Definitions, drawings and overlays whose code threw when it was painted last. */
  readonly #failed = new WeakSet<object>();
  /** Those that ever did. Each is reported once. */
  readonly #reported = new WeakSet<object>();

  #settings: ChartSettings;
  #chartTypeOptions: ChartState["chartTypeOptions"];
  #feed: Datafeed | null;
  #symbol: string;
  #timeframe: Timeframe;
  #symbolInfo: SymbolInfo | null = null;
  #paneWeights: Record<string, number> = {};
  #markers: readonly Marker[];
  #crosshair: CrosshairState | null = null;
  #weights: Uint8Array = new Uint8Array(0);
  /** Waits for data and a size, then for the older pages it needs. */
  #request: ViewRequest | null = null;
  #range: TimeRange | null = null;
  /** Bar spacing at the last `stateChange`. */
  #toldSpacing: number;
  /** The lists that listeners know. */
  #told: Pick<ChartDocument, "indicators" | "drawings">;
  #frame = 0;
  /** Milliseconds that the last full frame kept the browser busy. */
  #paintTime = 0;
  #dirty: "none" | "top" | "base" = "none";
  #constructed = false;
  #destroyed = false;

  constructor(container: HTMLElement, options: ChartOptions = {}) {
    const state = options.state && parseChartState(options.state);
    this.#symbol = state?.symbol ?? options.symbol ?? "";
    this.#timeframe = state?.timeframe ?? options.timeframe ?? "1d";
    // Throws when it is not one.
    parseTimeframe(this.#timeframe);
    this.#feed = options.feed ?? null;
    const given: Partial<ChartSettings> = { ...options, ...state };
    this.#settings = Object.fromEntries(
      Object.entries(defaultSettings()).map(([key, value]) => [
        key,
        given[key as keyof ChartSettings] ?? value,
      ]),
    ) as ChartSettings;
    checkSettings(this.#settings);
    this.#chartTypeOptions = state?.chartTypeOptions ?? options.chartTypeOptions ?? {};
    this.#paneWeights = state?.paneWeights ?? {};
    this.#markers = options.markers ?? [];
    this.#overlays = new Map(Object.entries(options.overlays ?? {}));
    this.#scopes = {
      drawings: options.drawingScope ?? "symbol",
      indicators: options.indicatorScope ?? "chart",
    };
    this.#startIndicators = (options.indicators ?? []).reduce<IndicatorState[]>(
      (list, init) => [...list, createIndicator(init, list)],
      [],
    );

    // Not before the options are known to be fine: a chart that throws leaves nothing behind.
    const document = container.ownerDocument;
    const make = (tag: string, className: string, parent: HTMLElement) => {
      const element = document.createElement(tag);
      element.className = className;
      return parent.appendChild(element);
    };
    this.element = make("div", "svechka", container);
    this.#surface = make("div", "svechka-surface", this.element);
    this.#surface.tabIndex = 0;
    this.#surface.setAttribute("role", "application");
    this.#base = make("canvas", "", this.#surface) as HTMLCanvasElement;
    this.#top = make("canvas", "", this.#surface) as HTMLCanvasElement;
    this.#probe = make("span", "svechka-probe", this.element);
    adoptCoreStyles(this.element);

    this.#applyTheme();
    this.#view = new ChartView(this.#timeframe, readTheme(this.#probe));
    if (state) this.#view.time.barSpacing = state.barSpacing;
    this.#toldSpacing = this.#view.time.barSpacing;
    this.#document = new ChartDocument(
      { drawings: state?.drawings ?? {}, indicators: state?.indicators ?? {} },
      this.#scopeKeys(),
      () => this.#documentChanged(),
    );
    this.#told = { indicators: this.#document.indicators, drawings: this.#document.drawings };
    this.history = this.#document;
    this.#market = new Market({
      bars: (change) => this.#barsChanged(change),
      tickInterval: () => {
        const cost = this.indicators.cost + this.#paintTime;
        // However slow the machine, the next update starts within a second of the last one's end.
        return cost > TICK_BUDGET ? Math.min(cost * 5, cost + 1000) : 0;
      },
      status: (status) => this.#emit("statusChange", status),
      info: (info) => {
        this.#symbolInfo = info;
        this.#applyPriceFormat();
        this.#marketSettingsChanged();
        this.#emit("symbolInfoChange", info);
      },
      error: (error) => this.#report(error),
    });
    this.indicators = new IndicatorManager(
      this.#document,
      () => ({
        bars: this.#market.bars,
        version: this.#market.version,
        timeframe: this.#timeframe,
        timezone: this.#dayZone,
      }),
      (error) => this.#report(error),
    );
    this.drawings = new DrawingManager(this.#document, () => {
      const { selected, tool } = this.drawings;
      this.#interaction.cancelPlacement();
      this.#surface.toggleAttribute("data-placing", tool !== null);
      if (tool) this.#surface.style.cursor = "crosshair";
      this.#emit("selectionChange", { selected, tool });
      this.#invalidate("top");
    });
    this.#interaction = new Interaction(this.#interactionHost());

    this.#layoutPanes();
    this.#seedIndicators();
    this.#relabel();
    this.#resizeObserver = new ResizeObserver(() => {
      this.#resize();
      // In the same frame, so that the old picture is never seen in the new size.
      this.flush();
    });
    this.#resizeObserver.observe(this.element);
    this.#themeObserver = new MutationObserver(() => this.refreshTheme());
    for (const target of [document.documentElement, document.body])
      this.#themeObserver.observe(target, {
        attributes: true,
        attributeFilter: ["class", "style", "data-theme", "data-mode"],
      });
    matchMedia("(prefers-color-scheme: dark)").addEventListener(
      "change",
      () => this.refreshTheme(),
      { signal: this.#abort.signal },
    );
    this.#watchPixelRatio();
    this.#resize();
    if (this.#feed) this.reload();
    else if (options.data) this.setData(options.data);
    this.#constructed = true;
  }

  // Events

  /** Listens to an event. Returns the function that stops listening. */
  on<K extends keyof ChartEvents>(
    event: K,
    listener: (payload: ChartEvents[K]) => void,
  ): () => void {
    return this.#events.on(event, listener);
  }

  #emit<K extends keyof ChartEvents>(event: K, payload: ChartEvents[K]): void {
    this.#events.emit(event, payload);
  }

  #report(error: Error): void {
    if (this.#constructed) this.#emit("error", error);
    // Nobody can listen before the constructor returns.
    else queueMicrotask(() => this.#emit("error", error));
  }

  #stateChanged(): void {
    this.#toldSpacing = this.#view.time.barSpacing;
    this.#emit("stateChange", null);
  }

  // Market and data

  get symbol(): string {
    return this.#symbol;
  }

  get timeframe(): Timeframe {
    return this.#timeframe;
  }

  /** What the feed said about the symbol, once it has answered. */
  get symbolInfo(): SymbolInfo | null {
    return this.#symbolInfo;
  }

  get feed(): Datafeed | null {
    return this.#feed;
  }

  get status(): MarketStatus {
    return this.#market.status;
  }

  /** The bars as the feed or host gave them. */
  get bars(): readonly Bar[] {
    return this.#market.bars;
  }

  /** The bars as painted: the chart type may transform them, as Heikin-Ashi does. */
  get displayedBars(): readonly Bar[] {
    return this.#view.bars;
  }

  /**
   * Switches symbol, timeframe or both. With a feed the bars are loaded; without one the chart is
   * emptied and waits for `setData`.
   */
  setMarket(market: { symbol?: string; timeframe?: Timeframe }): void {
    const symbol = market.symbol ?? this.#symbol;
    const timeframe = market.timeframe ?? this.#timeframe;
    // Throws when it is not one.
    parseTimeframe(timeframe);
    if (!this.#moveTo(symbol, timeframe)) return;
    this.#marketChanged();
    this.#stateChanged();
  }

  /** Replaces the feed. Null hands the data over to the host. */
  setFeed(feed: Datafeed | null): void {
    if (feed === this.#feed) return;
    this.#feed = feed;
    this.#symbolInfo = null;
    this.reload();
  }

  /** Asks the feed for everything again, for example after an error. */
  reload(): void {
    if (this.#destroyed) return;
    if (this.#feed && this.#symbol) this.#market.open(this.#feed, this.#symbol, this.#timeframe);
    else this.#market.clear();
  }

  /**
   * Replaces all bars. When they continue the ones on screen at either end the view stays where it
   * is, so replay can call this for every step.
   */
  setData(bars: readonly BarInput[]): void {
    this.#market.set(bars);
  }

  /** One live bar: replaces the bar with the same time, or is appended after the last one. */
  updateBar(bar: BarInput): void {
    this.#market.update(bar);
  }

  // Settings

  get settings(): Readonly<ChartSettings> {
    return this.#settings;
  }

  setOptions(patch: Partial<ChartSettings>): void {
    const entries = Object.entries(patch).filter(([, value]) => value !== undefined);
    const current = this.#settings;
    if (entries.every(([key, value]) => current[key as keyof ChartSettings] === value)) return;
    const next = { ...current, ...Object.fromEntries(entries) } as ChartSettings;
    if (next.chartType !== current.chartType && !chartTypeRegistry.get(next.chartType))
      throw new Error(`Unknown chart type "${next.chartType}"`);
    checkSettings(next);
    this.#applySettings(next);
    const { chartType, scaleMode, colors } = current;
    if (next.chartType !== chartType || next.scaleMode !== scaleMode || next.colors !== colors)
      this.#stateChanged();
  }

  #applySettings(next: ChartSettings): void {
    const previous = this.#settings;
    this.#settings = next;
    if (next.theme !== previous.theme || next.colors !== previous.colors) {
      this.#applyTheme();
      this.refreshTheme();
    }
    if (next.chartType !== previous.chartType) this.#transformBars();
    if (next.scaleMode !== previous.scaleMode) {
      this.#view.main.scale.mode = next.scaleMode;
      this.#view.main.scale.auto = true;
    }
    this.#applyPriceFormat();
    this.#marketSettingsChanged();
    this.#emit("settingsChange", next);
  }

  /** Current options of a chart type, with defaults filled in. */
  getChartTypeOptions(type: string): Record<string, FieldValue> {
    const definition = chartTypeRegistry.get(type);
    if (!definition) throw new Error(`Unknown chart type "${type}"`);
    return parseFieldValues(definition.options, this.#chartTypeOptions[type]);
  }

  setChartTypeOptions(type: string, options: Record<string, FieldValue>): void {
    this.#chartTypeOptions = {
      ...this.#chartTypeOptions,
      [type]: { ...this.#chartTypeOptions[type], ...options },
    };
    this.#invalidate("base");
    this.#emit("settingsChange", this.#settings);
    this.#stateChanged();
  }

  /** Reads the CSS variables again. Called automatically when `<html>` or `<body>` change theme. */
  refreshTheme(): void {
    const next = readTheme(this.#probe);
    const { theme } = this.#view;
    if (next.font === theme.font && THEME_TOKENS.every((token) => next[token] === theme[token]))
      return;
    this.#view.theme = next;
    this.#invalidate("base");
    this.#emit("settingsChange", this.#settings);
  }

  /** Resolved theme colors and font. */
  get theme() {
    return this.#view.theme;
  }

  /** Formats a price the way the price axis does. */
  formatPrice(price: number): string {
    return (
      this.#settings.formatPrice?.(price) ??
      formatPrice(price, this.#view.priceFormat.precision, this.#settings.locale)
    );
  }

  // View

  /** Time at the first and last visible bar position, or null without data. */
  getVisibleRange(): TimeRange | null {
    const { time, bars, timeframe, dayZone } = this.#view;
    if (!bars.length || !time.width) return null;
    // Half a bar, unless not even one fits.
    const edge = Math.min(0.5, (time.right - time.left) / 2);
    return {
      from: timeOfLogical(bars, timeframe, time.left + edge, dayZone),
      to: timeOfLogical(bars, timeframe, time.right - edge, dayZone),
    };
  }

  /**
   * Shows the bars from `from` to `to`, also after a change of size, until something else moves the
   * view. Before the data arrives it is remembered and applied then. With a feed, older bars are
   * loaded until `from` is there, unless more than 50,000 are missing.
   */
  setVisibleRange(range: TimeRange): void {
    checkFinite("setVisibleRange", range.from, range.to);
    this.#whenReady(
      ({ time, bars, timeframe, dayZone }) =>
        time.setRange(
          logicalOfTime(bars, timeframe, range.from, dayZone) - 0.5,
          logicalOfTime(bars, timeframe, range.to, dayZone) + 0.5,
        ),
      range.from,
    );
  }

  /** Brings a time to the center, or to the right edge, at the current zoom. */
  scrollTo(time: number, align: "center" | "right" = "center"): void {
    checkFinite("scrollTo", time);
    this.#whenReady((view) => {
      const half = view.time.width / view.time.barSpacing / 2;
      view.time.right = view.indexOf(time) + (align === "center" ? half : 0.5);
      view.time.clamp();
    }, time);
  }

  scrollToEnd(): void {
    this.#whenReady((view) => view.time.scrollToEnd());
  }

  /** Shows every bar. */
  fit(): void {
    this.#whenReady((view) => view.time.fit());
  }

  /** `factor` above 1 zooms in around the middle of the view. */
  zoom(factor: number): void {
    checkFinite("zoom", factor);
    this.#whenReady((view) => view.time.zoom(factor, view.time.width / 2));
  }

  /** Lets the main price axis fit the visible bars again after it was dragged. */
  resetPriceScale(): void {
    this.#view.main.scale.auto = true;
    this.#invalidate("base");
  }

  get panes(): readonly PaneLayout[] {
    return this.#view.panes.map(({ id, top, height }) => ({ id, top, height }));
  }

  /**
   * Converts between data and pixels inside a pane as it is now, to place HTML next to a price or to
   * print a value the way the pane's axis does. Null when there is no such pane.
   */
  paneView(id = "main"): PaneView | null {
    const pane = this.#view.pane(id);
    return pane ? this.#view.paneView(pane) : null;
  }

  /**
   * Like `paneView`, but for the points of drawings: a time at which the market was closed belongs to
   * the next bar, and one before the first bar is placed by the average distance of the bars.
   */
  drawingView(id = "main"): PaneView | null {
    const pane = this.#view.pane(id);
    return pane ? this.#view.drawingView(pane) : null;
  }

  /** Shows the crosshair at a time, as for a chart that follows another one. Null hides it. */
  setCrosshair(position: { time: number; price?: number } | null): void {
    if (!position || !this.#view.bars.length) return this.#setCrosshair(null);
    const { time, price } = position;
    checkFinite("setCrosshair", time, price ?? 0);
    this.#setCrosshair({
      index: this.#view.anchorIndex(time),
      at: price === undefined ? null : { price },
    });
  }

  // Host content

  /** Signs attached to bars. They belong to the host: they are neither editable nor saved. */
  setMarkers(markers: readonly Marker[]): void {
    this.#markers = markers;
    this.#invalidate("base");
  }

  /** Centers the bar of a marker. */
  scrollToMarker(id: string): void {
    const marker = this.#markers.find((candidate) => candidate.id === id);
    if (marker) this.scrollTo(marker.time);
  }

  /** Paints shapes on the main pane with every frame. Not editable, not saved. Null removes it. */
  setOverlay(id: string, overlay: Overlay | null): void {
    if (overlay) this.#overlays.set(id, overlay);
    else this.#overlays.delete(id);
    this.#invalidate("base");
  }

  // State

  /** Everything the user set up, as plain JSON. */
  getState(): ChartState {
    return {
      version: 1,
      symbol: this.#symbol,
      timeframe: this.#timeframe,
      chartType: this.#settings.chartType,
      chartTypeOptions: this.#chartTypeOptions,
      scaleMode: this.#settings.scaleMode,
      colors: this.#settings.colors,
      barSpacing: this.#view.time.barSpacing,
      paneWeights: this.#paneWeights,
      ...this.#document.contents,
    };
  }

  /** Restores a state from `getState` or parsed JSON. Throws `StateError` when it is not valid. */
  setState(input: unknown): void {
    const state = parseChartState(input);
    const moved = this.#moveTo(state.symbol, state.timeframe);
    this.#chartTypeOptions = state.chartTypeOptions;
    this.#paneWeights = state.paneWeights;
    this.#document.load(
      { drawings: state.drawings, indicators: state.indicators },
      this.#scopeKeys(),
    );
    this.#setSpacing(state.barSpacing);
    this.#view.time.clamp();
    const { chartType, scaleMode, colors } = state;
    this.#applySettings({ ...this.#settings, chartType, scaleMode, colors });
    if (moved) this.#marketChanged();
    else this.#seedIndicators();
    this.#viewChanged();
    this.#stateChanged();
  }

  /** The chart as an image, without the crosshair, the selection and a drawing being placed. */
  screenshot(): HTMLCanvasElement {
    this.#dirty = "base";
    this.flush();
    const image = this.element.ownerDocument.createElement("canvas");
    image.width = this.#base.width;
    image.height = this.#base.height;
    const canvas = image.getContext("2d");
    const top = this.#top.getContext("2d");
    // Canvas refuses to copy an empty picture, as of a chart that has not been shown yet.
    if (canvas && top && image.width && image.height) {
      const scene = this.#scene();
      paintTop(top, { ...scene, crosshair: null, selected: null, hovered: null, preview: null });
      canvas.drawImage(this.#base, 0, 0);
      canvas.drawImage(this.#top, 0, 0);
    }
    this.#invalidate("top");
    return image;
  }

  /** Paints now instead of in the next animation frame. */
  flush(): void {
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    const dirty = this.#dirty;
    if (dirty === "none" || this.#destroyed) return;
    // Before painting: whatever listeners change meanwhile needs another frame.
    this.#dirty = "none";
    const resized = this.#fitCanvas();
    const base = this.#base.getContext("2d");
    const top = this.#top.getContext("2d");
    if (!base || !top) return;
    let scene = this.#scene();
    if (dirty === "base" || resized) {
      autoscale(scene);
      const wanted = paintBase(base, scene);
      const { priceAxisWidth } = this.#view;
      // Grows at once but shrinks only when it clearly pays off, so that panning does not jitter.
      if (wanted > priceAxisWidth || wanted < priceAxisWidth - 14) {
        this.#view.setPriceAxisWidth(wanted);
        scene = this.#scene();
        autoscale(scene);
        paintBase(base, scene);
      }
    }
    paintTop(top, scene);
    this.#rangeChanged();
  }

  destroy(): void {
    if (this.#destroyed) return;
    this.#destroyed = true;
    cancelAnimationFrame(this.#frame);
    this.#market.close();
    this.#interaction.destroy();
    this.#resizeObserver.disconnect();
    this.#themeObserver.disconnect();
    this.#abort.abort();
    this.element.remove();
    this.#emit("destroy", null);
    this.#events.clear();
  }

  // Internals

  get #pixelRatio(): number {
    return window.devicePixelRatio || 1;
  }

  /** Zone in which days of this market begin. */
  get #dayZone(): string {
    return this.#symbolInfo?.timezone || this.#settings.exchangeTimezone;
  }

  get #axisZone(): string {
    return isIntraday(this.#timeframe) ? this.#settings.timezone : this.#dayZone;
  }

  get #chartType(): ChartTypeDefinition {
    return chartTypeRegistry.get(this.#settings.chartType) ?? chartTypeRegistry.get("candles")!;
  }

  #scopeKeys() {
    return {
      drawings: scopeKey(this.#scopes.drawings, this.#symbol, this.#timeframe),
      indicators: scopeKey(this.#scopes.indicators, this.#symbol, this.#timeframe),
    };
  }

  #invalidate(layer: "top" | "base"): void {
    if (this.#dirty !== "base") this.#dirty = layer;
    if (!this.#frame && !this.#destroyed)
      this.#frame = requestAnimationFrame(() => {
        this.#frame = 0;
        if (this.#dirty === "base") this.#measurePaint();
        this.flush();
      });
  }

  /**
   * Times the coming frame until the browser is free again. Without a GPU it draws the canvas after
   * our code has returned, and that is most of the work.
   */
  #measurePaint(): void {
    // Has a cost of its own, so it happens before the clock starts.
    this.indicators.computed();
    const start = performance.now();
    setTimeout(() => (this.#paintTime = performance.now() - start));
  }

  #scene(): Scene {
    const chartType = this.#chartType;
    return {
      view: this.#view,
      traded: this.#market.bars,
      weights: this.#weights,
      timezone: this.#axisZone,
      locale: this.#settings.locale,
      pixelRatio: this.#pixelRatio,
      chartType,
      chartTypeOptions: parseFieldValues(chartType.options, this.#chartTypeOptions[chartType.type]),
      indicators: this.indicators.computed(),
      drawings: this.drawings.list,
      preview: this.#interaction.preview,
      selected: this.drawings.selected,
      hovered: this.#interaction.hovered,
      markers: this.#markers,
      overlays: this.#overlays.values(),
      crosshair: this.#crosshair,
      grid: this.#settings.grid,
      lastPriceLine: this.#settings.lastPriceLine,
      attempt: (source, paint) => this.#attempt(source, paint),
    };
  }

  /** Plugins and overlays that throw must not stop the chart from painting. */
  #attempt(source: object, run: () => void): void {
    try {
      run();
      this.#failed.delete(source);
    } catch (cause) {
      this.#failed.add(source);
      if (this.#reported.has(source)) return;
      this.#reported.add(source);
      this.#report(toError(cause));
    }
  }

  #interactionHost(): InteractionHost {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const chart = this;
    return {
      element: this.#surface,
      view: this.#view,
      document: this.#document,
      drawings: this.drawings,
      failed: this.#failed,
      get markers() {
        return chart.#markers;
      },
      get crosshairMode() {
        return chart.#settings.crosshair;
      },
      get wheelZoom() {
        return chart.#settings.wheelZoom;
      },
      viewChanged: () => {
        // The user took over.
        this.#request = null;
        this.#viewChanged();
        // Where the view is in time is not saved.
        if (this.#view.time.barSpacing !== this.#toldSpacing) this.#stateChanged();
      },
      panesResized: (heights) => {
        this.#paneWeights = { ...this.#paneWeights, ...this.#view.weightsFor(heights) };
        this.#layoutPanes();
        this.#stateChanged();
      },
      crosshairChanged: (crosshair) => this.#setCrosshair(crosshair),
      repaint: () => this.#invalidate("top"),
      clicked: ({ x, y }, pane) =>
        this.#emit(
          "click",
          this.#eventAt({
            index: this.#view.indexAt(x),
            at: { pane: pane.id, y: y - pane.top },
          }),
        ),
      doubleClicked: (drawing) => this.#emit("doubleClick", { drawing }),
      markerClicked: (id) => this.#emit("markerClick", { id }),
    };
  }

  #eventAt(crosshair: CrosshairState): CrosshairEvent {
    const { index } = crosshair;
    const line = crosshairLine(this.#view, crosshair);
    return {
      time: this.#view.timeAt(index),
      bar: this.#view.bars[index] ?? null,
      price: line?.price ?? null,
      pane: line?.pane.id ?? null,
    };
  }

  #setCrosshair(crosshair: CrosshairState | null): void {
    if (!crosshair && !this.#crosshair) return;
    this.#crosshair = crosshair;
    this.#invalidate("top");
    this.#emit("crosshair", crosshair && this.#eventAt(crosshair));
  }

  #resize(): void {
    const { clientWidth, clientHeight } = this.element;
    // Hidden, as behind a maximized chart. Come back as it was.
    if (!clientWidth || !clientHeight) return;
    // A container outside the page has no theme yet.
    if (!this.#view.width) this.refreshTheme();
    const { time } = this.#view;
    const hadRoom = time.width > 0;
    this.#view.resize(clientWidth, clientHeight);
    // All bars in a panel that was still opening are a speck in the open one.
    if (!hadRoom || time.barSpacing < 2) this.#setSpacing(time.barSpacing);
    this.#layoutPanes();
    this.#settleView();
  }

  /** Gives the canvases one pixel per device pixel. Returns whether that emptied them. */
  #fitCanvas(): boolean {
    const ratio = this.#pixelRatio;
    const width = Math.round(this.#view.width * ratio);
    const height = Math.round(this.#view.height * ratio);
    const { time } = this.#view;
    if (this.#base.width === width && this.#base.height === height && time.pixelRatio === ratio)
      return false;
    time.pixelRatio = ratio;
    for (const canvas of [this.#base, this.#top]) {
      canvas.width = width;
      canvas.height = height;
      // Not 100%: at a ratio of 1.25 that would stretch the picture by a fraction of a pixel.
      canvas.style.width = `${width / ratio}px`;
      canvas.style.height = `${height / ratio}px`;
      canvas.getContext("2d")?.scale(ratio, ratio);
    }
    return true;
  }

  /** Repaints when the page is zoomed or the window moves to another screen. */
  #watchPixelRatio(): void {
    matchMedia(`(resolution: ${this.#pixelRatio}dppx)`).addEventListener(
      "change",
      () => {
        this.#invalidate("base");
        this.#watchPixelRatio();
      },
      { once: true, signal: this.#abort.signal },
    );
  }

  #layoutPanes(): void {
    const own = this.indicators
      .computed()
      .filter((indicator) => indicator.state.pane === "own")
      .map((indicator) => indicator.state.id);
    this.#view.layout(["main", ...own], this.#paneWeights);
    this.#view.main.scale.mode = this.#settings.scaleMode;
    this.#formatPanes();
    this.#invalidate("base");
    this.#emit("panesChange", this.panes);
  }

  #formatPanes(): void {
    const { locale } = this.#settings;
    this.#view.locale = locale;
    for (const pane of this.#view.panes) {
      if (pane.id === "main") {
        pane.format = (price) => this.formatPrice(price);
        pane.minMove = this.#view.priceFormat.minMove;
        continue;
      }
      const definition = this.indicators
        .computed()
        .find((indicator) => indicator.state.id === pane.id)?.definition;
      pane.minMove = 0;
      pane.format = (value) => {
        if (definition?.compact) return formatCompact(value, locale);
        // Enough decimals to tell values apart in the pane's range: MACD of BTC and of a penny coin.
        const range = pane.scale.max - pane.scale.min;
        const needed = Math.min(8, Math.max(2, Math.ceil(2 - Math.log10(range))));
        return formatPrice(value, definition?.precision ?? needed, locale);
      };
    }
  }

  #applyPriceFormat(): void {
    this.#view.priceFormat =
      this.#settings.priceFormat ??
      this.#symbolInfo?.priceFormat ??
      inferPriceFormat(this.#market.bars);
    this.#formatPanes();
  }

  #applyTheme(): void {
    const { style } = this.element;
    const { theme, colors } = this.#settings;
    style.colorScheme = theme === "auto" ? "" : theme;
    for (const token of THEME_TOKENS) {
      const color = pageColor(colors[token] ?? "");
      // Here `var()` and `light-dark()` are fine. jsdom cannot tell.
      if (color && (globalThis.CSS?.supports?.("color", color) ?? true))
        style.setProperty(`--_${token}`, color);
      else style.removeProperty(`--_${token}`);
    }
  }

  #relabel(): void {
    this.#surface.setAttribute("aria-label", `${this.#symbol} ${this.#timeframe}`.trim());
  }

  /** Empties the chart and points it at a market. `#marketChanged` has to follow. */
  #moveTo(symbol: string, timeframe: Timeframe): boolean {
    if (symbol === this.#symbol && timeframe === this.#timeframe) return false;
    if (symbol !== this.#symbol) this.#symbolInfo = null;
    this.#symbol = symbol;
    this.#timeframe = timeframe;
    this.#view.timeframe = timeframe;
    this.#request = null;
    this.reload();
    return true;
  }

  /** Listeners may ask for a view of the new market, so its predecessor's bars are gone by now. */
  #marketChanged(): void {
    this.drawings.setTool(null);
    this.#document.activate(this.#scopeKeys());
    this.#seedIndicators();
    this.#relabel();
    this.#emit("marketChange", { symbol: this.#symbol, timeframe: this.#timeframe });
  }

  #seedIndicators(): void {
    if (this.#document.hasIndicatorSet) return;
    this.#document.seedIndicators(this.#startIndicators);
    this.#documentChanged();
  }

  /** Recomputes what depends on time zones and price formats, then repaints. */
  #marketSettingsChanged(): void {
    this.#view.dayZone = this.#dayZone;
    this.#weights = tickWeights(this.#market.bars, this.#axisZone);
    this.#invalidate("base");
  }

  #documentChanged(): void {
    const { selected } = this.drawings;
    if (selected && !this.drawings.get(selected)) this.drawings.select(null);
    const { indicators, drawings } = this.#told;
    this.#told = { indicators: this.indicators.list, drawings: this.drawings.list };
    if (this.#told.indicators !== indicators) {
      this.#layoutPanes();
      this.#emit("indicatorsChange", this.indicators.list);
    }
    if (this.#told.drawings !== drawings) {
      // An overlay may paint something for the drawings.
      this.#invalidate(this.#overlays.size ? "base" : "top");
      this.#emit("drawingsChange", this.drawings.list);
    }
    this.#stateChanged();
  }

  #transformBars(): void {
    const { bars } = this.#market;
    const type = this.#chartType;
    this.#view.bars = bars;
    this.#attempt(type, () => (this.#view.bars = type.transform?.(bars) ?? bars));
    this.#invalidate("base");
  }

  #barsChanged(change: BarsChange): void {
    const { bars } = this.#market;
    const { time } = this.#view;
    this.#view.dayZone = this.#dayZone;
    this.#transformBars();
    switch (change.kind) {
      case "reset":
        this.#interaction.reset();
        this.#setCrosshair(null);
        time.count = bars.length;
        this.#setSpacing(time.barSpacing);
        for (const pane of this.#view.panes) pane.scale.auto = true;
        this.#applyPriceFormat();
        time.scrollToEnd();
        break;
      case "extend":
        time.prepend(change.prepended);
        time.extend(bars.length);
        // The last page of history tells how many bars there are to zoom out to.
        if (change.prepended > 0) this.#setSpacing(time.barSpacing);
        if (this.#crosshair) this.#crosshair.index += change.prepended;
        break;
      case "update":
        break;
    }
    const measured = !this.#settings.priceFormat && !this.#symbolInfo?.priceFormat;
    // A replay may start with a few round prices, and a live bar with one.
    if (measured && inferPriceFormat(bars.slice(-1)).precision > this.#view.priceFormat.precision)
      this.#applyPriceFormat();
    time.clamp();
    if (change.kind !== "update") this.#weights = tickWeights(bars, this.#axisZone);
    this.#emit("barsChange", bars);
    this.#settleView();
  }

  /**
   * Keeps a saved zoom until there is room, and bars and pages that may follow, to measure it
   * against.
   */
  #setSpacing(spacing: number): void {
    const { time } = this.#view;
    const loaded = this.#market.bars.length;
    if (loaded && time.width)
      time.setSpacing(spacing, this.#market.hasOlder ? Math.max(loaded, PAGING_VIEW) : loaded);
    else time.barSpacing = spacing;
  }

  #whenReady(apply: ViewRequest["apply"], from = Infinity): void {
    this.#request = { apply, from };
    this.#settleView();
  }

  /** Runs a waiting view request, again for every older page until the bars reach far enough. */
  #settleView(): void {
    const request = this.#request;
    const { bars, time } = this.#view;
    if (request && bars.length && time.width > 0) {
      request.apply(this.#view);
      const waits =
        request.from < bars[0]!.time &&
        this.#market.hasOlder &&
        this.#view.indexOf(request.from) > -PAGING_REACH;
      if (!waits) this.#request = null;
    }
    this.#viewChanged();
  }

  #viewChanged(): void {
    this.#invalidate("base");
    this.#rangeChanged();
    const { bars, time } = this.#view;
    if (!bars.length || time.left >= PAGING_MARGIN) return;
    const { from, to } = time.visible();
    if (this.#request || to - from < PAGING_VIEW) void this.#market.loadOlder();
  }

  #rangeChanged(): void {
    const range = this.getVisibleRange();
    if (!range || (range.from === this.#range?.from && range.to === this.#range.to)) return;
    this.#range = range;
    this.#emit("rangeChange", range);
  }
}
