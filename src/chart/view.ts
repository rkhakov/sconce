import { indexOfAnchor, indexOfTime, timeOfAnchor, timeOfIndex } from "../data/time-index";
import type { PaneView } from "../drawings/types";
import type { Bar, Point, PriceFormat, Timeframe } from "../types";
import { PriceScale } from "../view/price-scale";
import type { Theme } from "../view/theme";
import { TimeScale } from "../view/time-scale";

export const TIME_AXIS_HEIGHT = 26;
export const SEPARATOR = 1;
/** Pointer reach of a separator, above and below it. */
const SEPARATOR_REACH = 4;
export const MIN_PANE_HEIGHT = 32;
/** The main pane is this many times as tall as an indicator pane. */
const MAIN_WEIGHT = 3;

export interface Pane {
  /** `"main"`, or the id of the indicator it belongs to. */
  id: string;
  top: number;
  height: number;
  scale: PriceScale;
  minMove: number;
  format(value: number): string;
}

export type Region =
  | { kind: "plot"; pane: Pane }
  | { kind: "priceAxis"; pane: Pane }
  | { kind: "separator"; above: Pane; below: Pane }
  | { kind: "timeAxis" };

/** Geometry of one chart: which pixel is which price, time and pane. */
export class ChartView {
  readonly time = new TimeScale();
  width = 0;
  height = 0;
  priceAxisWidth = 56;
  panes: readonly Pane[] = [];
  /** Bars as painted, after the chart type's transform. */
  bars: readonly Bar[] = [];
  timeframe: Timeframe;
  /** Zone in which days of this market begin. */
  dayZone = "UTC";
  theme: Theme;
  locale = "en";
  priceFormat: PriceFormat = { precision: 2, minMove: 0.01 };

  constructor(timeframe: Timeframe, theme: Theme) {
    this.timeframe = timeframe;
    this.theme = theme;
  }

  get plotHeight(): number {
    return Math.max(0, this.height - TIME_AXIS_HEIGHT);
  }

  get main(): Pane {
    return this.panes[0]!;
  }

  pane(id: string): Pane | undefined {
    return this.panes.find((pane) => pane.id === id);
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.time.resize(Math.max(0, width - this.priceAxisWidth));
  }

  setPriceAxisWidth(width: number): void {
    this.priceAxisWidth = width;
    this.resize(this.width, this.height);
  }

  /** Stacks panes from top to bottom, sharing the height by weight. */
  layout(ids: readonly string[], weights: Readonly<Record<string, number>>): void {
    const weightOf = (id: string) => weights[id] ?? (id === "main" ? MAIN_WEIGHT : 1);
    // All 0 when every pane was dragged to its smallest height.
    const total = ids.reduce((sum, id) => sum + weightOf(id), 0) || 1;
    const free = Math.max(0, this.plotHeight - SEPARATOR * (ids.length - 1));
    const smallest = Math.min(MIN_PANE_HEIGHT, free / ids.length);
    const extra = free - smallest * ids.length;
    let top = 0;
    this.panes = ids.map((id, i) => {
      const last = i === ids.length - 1;
      const height = last
        ? Math.max(0, this.plotHeight - top)
        : Math.round(smallest + (extra * weightOf(id)) / total);
      const known = this.pane(id);
      const pane = known ?? { id, scale: new PriceScale(), minMove: 0.01, format: String };
      const next: Pane = { ...pane, top, height };
      // A pane without room still turns pixels into prices: a drag may go on over it.
      next.scale.height = Math.max(1, height);
      top += height + SEPARATOR;
      return next;
    });
  }

  /** Weights that give the current panes these heights. A pane added later still gets a fair share. */
  weightsFor(heights: Readonly<Record<string, number>>): Record<string, number> {
    const total = MAIN_WEIGHT + this.panes.length - 1;
    // The last pane takes what rounding left over, which can be a pixel less than the smallest height.
    const extra = this.panes.map((pane) =>
      Math.max(0, (heights[pane.id] ?? pane.height) - MIN_PANE_HEIGHT),
    );
    const sum = extra.reduce((a, b) => a + b, 0) || 1;
    return Object.fromEntries(this.panes.map((pane, i) => [pane.id, (extra[i]! / sum) * total]));
  }

  region(point: Point): Region | null {
    const { x, y } = point;
    if (x < 0 || y < 0 || x > this.width || y > this.height) return null;
    if (y >= this.plotHeight) return { kind: "timeAxis" };
    for (let i = 1; i < this.panes.length; i += 1)
      if (Math.abs(y - this.panes[i]!.top) <= SEPARATOR_REACH)
        return { kind: "separator", above: this.panes[i - 1]!, below: this.panes[i]! };
    const pane = this.panes.findLast((candidate) => candidate.top <= y) ?? this.main;
    return { kind: x < this.time.width ? "plot" : "priceAxis", pane };
  }

  /** Bar under a pixel; past the ends of the data it keeps counting. */
  indexAt(x: number): number {
    return Math.round(this.time.logicalAt(x));
  }

  timeAt(index: number): number {
    return timeOfIndex(this.bars, this.timeframe, index, this.dayZone);
  }

  indexOf(time: number): number {
    return indexOfTime(this.bars, this.timeframe, time, this.dayZone);
  }

  anchorIndex(time: number): number {
    return indexOfAnchor(this.bars, this.timeframe, time, this.dayZone);
  }

  anchorTime(index: number): number {
    return timeOfAnchor(this.bars, this.timeframe, index, this.dayZone);
  }

  paneView(pane: Pane): PaneView {
    return {
      width: this.time.width,
      height: pane.height,
      bars: this.bars,
      timeframe: this.timeframe,
      theme: this.theme,
      locale: this.locale,
      x: (time) => this.time.x(this.indexOf(time)),
      y: (price) => pane.scale.y(price),
      timeAt: (x) => this.timeAt(this.indexAt(x)),
      priceAt: (y) => pane.scale.priceAt(y),
      indexOf: (time) => this.indexOf(time),
      formatPrice: pane.format,
    };
  }

  /** What drawings are placed with: here the times are those of anchors. */
  drawingView(pane: Pane): PaneView {
    return {
      ...this.paneView(pane),
      x: (time) => this.time.x(this.anchorIndex(time)),
      timeAt: (x) => this.anchorTime(this.indexAt(x)),
      indexOf: (time) => this.anchorIndex(time),
    };
  }
}
