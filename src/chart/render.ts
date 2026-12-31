import type { ChartTypeDefinition } from "../chart-types/types";
import { drawingHandles, drawingShapes } from "../drawings/geometry";
import { drawingRegistry } from "../drawings/manager";
import type { Drawing, PaneView } from "../drawings/types";
import type { FieldValues, Fields } from "../fields";
import { levelValue, plotValue, type ComputedIndicator } from "../indicators/manager";
import { placeMarkers, type Marker } from "../paint/markers";
import {
  extendRange,
  paintPlots,
  sharpLine,
  valuesOf,
  type Extent,
  type PlotView,
} from "../paint/plots";
import { paintShape, type Shape } from "../paint/shapes";
import type { Bar, Point } from "../types";
import { formatCrosshairTime, formatPrice } from "../view/format";
import { PriceScale } from "../view/price-scale";
import { resolveColor, type Theme } from "../view/theme";
import { selectTicks, tickLabel, tickWeight } from "../view/time-ticks";
import { SEPARATOR, TIME_AXIS_HEIGHT, type ChartView, type Pane } from "./view";

/** Paints host shapes over the candles, in the pixels of the main pane. */
export type Overlay = (view: PaneView) => readonly Shape[];

export interface CrosshairState {
  index: number;
  /**
   * The pointer keeps its place while the scale moves, a price on the main pane does not. Null when
   * only the time is known, as with a crosshair synchronized from another chart.
   */
  at: { pane: string; y: number } | { price: number } | null;
}

/** The crosshair's horizontal line on the scale as it is now. It may be out of view. */
export const crosshairLine = (
  view: ChartView,
  { at }: CrosshairState,
): { pane: Pane; y: number; price: number } | null => {
  if (!at) return null;
  if ("price" in at) return { pane: view.main, y: view.main.scale.y(at.price), price: at.price };
  const pane = view.pane(at.pane);
  return pane ? { pane, y: at.y, price: pane.scale.priceAt(at.y) } : null;
};

/** Everything one frame shows. */
export interface Scene {
  view: ChartView;
  /** Bars before the chart type's transform. The last price and changes in percent are real ones. */
  traded: readonly Bar[];
  weights: Uint8Array;
  timezone: string;
  locale: string;
  pixelRatio: number;
  chartType: ChartTypeDefinition;
  chartTypeOptions: FieldValues<Fields>;
  indicators: readonly ComputedIndicator[];
  drawings: readonly Drawing[];
  /** The drawing being placed. */
  preview: Drawing | null;
  selected: string | null;
  hovered: string | null;
  markers: readonly Marker[];
  overlays: Iterable<Overlay>;
  crosshair: CrosshairState | null;
  grid: boolean;
  lastPriceLine: boolean;
  /** Runs plugin or host code. When it throws, `source` is reported and the rest is still painted. */
  attempt(source: object, paint: () => void): void;
}

const AXIS_FONT = 11;
const PRICE_GAP = 38;
const TIME_GAP = 76;
const TAG_HEIGHT = 18;

const isMain = (indicator: ComputedIndicator) => indicator.state.pane === "main";
const hasOwnScale = ({ state, definition }: ComputedIndicator) =>
  state.pane === "main" && definition.ownScale !== undefined;

const indicatorExtent = (
  indicator: ComputedIndicator,
  extent: Extent,
  from: number,
  to: number,
): void => {
  for (const plot of indicator.plots) {
    if (plot.kind === "fill" || indicator.state.styles[plot.id]?.hidden) continue;
    const offset = plot.offset ?? 0;
    if (plot.kind === "level") {
      const level = [levelValue(indicator.params, plot.value)];
      if (!isMain(indicator)) extendRange(extent, level, 0, 0);
      continue;
    }
    if (plot.kind === "histogram") extendRange(extent, [0], 0, 0);
    extendRange(extent, valuesOf(indicator.outputs[plot.id]), from - offset, to - offset);
  }
};

/** Fits every pane that is on auto to what is in view. */
export const autoscale = (scene: Scene): void => {
  const { view, indicators } = scene;
  const { bars } = view;
  const { from, to } = view.time.visible();
  const { scale } = view.main;
  // A change from a price of 0 has no size.
  if (from <= to) scale.rebase(scene.traded[from]!.close || 1);
  if (scale.auto && from <= to) {
    const above = scale.mode === "log" ? 0 : -Infinity;
    const extent = { low: Infinity, high: -Infinity, above };
    for (let i = from; i <= to; i += 1) {
      const bar = bars[i]!;
      const [low, high] =
        scene.chartType.extent === "close" ? [bar.close, bar.close] : [bar.low, bar.high];
      if (low > above && low < extent.low) extent.low = low;
      if (high > above && high > extent.high) extent.high = high;
    }
    for (const indicator of indicators)
      if (indicator.state.visible && isMain(indicator) && !hasOwnScale(indicator))
        indicatorExtent(indicator, extent, from, Math.floor(view.time.right));
    // Only prices that a log scale cannot show.
    if (extent.low > extent.high) extent.low = extent.high = 1;
    const room = scene.markers.length ? 0.06 : 0;
    const volume = indicators.some((item) => item.state.visible && hasOwnScale(item));
    scale.fit(extent.low, extent.high, {
      top: 0.1 + room,
      bottom: Math.max(volume ? 0.18 : 0, 0.08 + room),
    });
  }
  for (const indicator of indicators) {
    if (isMain(indicator)) continue;
    const pane = view.pane(indicator.state.id);
    if (!pane?.scale.auto) continue;
    const { range } = indicator.definition;
    if (range) {
      pane.scale.min = range.min;
      pane.scale.max = range.max;
      continue;
    }
    const extent = { low: Infinity, high: -Infinity, above: -Infinity };
    indicatorExtent(indicator, extent, from, Math.floor(view.time.right));
    if (extent.low <= extent.high)
      pane.scale.fit(extent.low, extent.high, { top: 0.1, bottom: 0.1 });
  }
};

/** What the price axis prints at `price`: the price, or its change in the relative modes. */
const axisText = (view: ChartView, pane: Pane, price: number): string =>
  unitText(view, pane, pane.scale.toUnit(price), price);

const unitText = ({ locale }: ChartView, pane: Pane, unit: number, price: number): string => {
  const { mode } = pane.scale;
  if (mode === "percent") return `${unit > 0 ? "+" : ""}${formatPrice(unit, 2, locale)}%`;
  return mode === "indexed" ? formatPrice(unit, 2, locale) : pane.format(price);
};

const inPane = (
  canvas: CanvasRenderingContext2D,
  view: ChartView,
  pane: Pane,
  paint: () => void,
): void => {
  // Squeezed out of a very low chart. Gradients cannot be made for it.
  if (pane.height <= 0) return;
  canvas.save();
  canvas.translate(0, pane.top);
  canvas.beginPath();
  canvas.rect(0, 0, view.time.width, pane.height);
  canvas.clip();
  paint();
  canvas.restore();
};

const paintTag = (
  canvas: CanvasRenderingContext2D,
  view: ChartView,
  y: number,
  text: string,
  background: string,
  color: string,
): void => {
  const top = Math.round(y - TAG_HEIGHT / 2);
  canvas.fillStyle = background;
  canvas.beginPath();
  canvas.roundRect(view.time.width + 1, top, view.priceAxisWidth - 3, TAG_HEIGHT, [0, 3, 3, 0]);
  canvas.fill();
  canvas.fillStyle = color;
  canvas.fillText(text, view.time.width + 8, top + TAG_HEIGHT / 2 + 0.5);
};

const setAxisFont = (canvas: CanvasRenderingContext2D, view: ChartView): void => {
  canvas.font = `${AXIS_FONT}px ${view.theme.font}`;
  canvas.textBaseline = "middle";
  canvas.textAlign = "left";
};

const paintIndicator = (
  canvas: CanvasRenderingContext2D,
  scene: Scene,
  indicator: ComputedIndicator,
  scale: PriceScale,
): void => {
  const { view } = scene;
  const plotView: PlotView = {
    canvas,
    // Plots shifted to the right continue past the last bar.
    from: Math.floor(view.time.left),
    to: Math.ceil(view.time.right),
    barSpacing: view.time.barSpacing,
    width: view.time.width,
    pixelRatio: scene.pixelRatio,
    theme: view.theme,
    x: (index) => view.time.x(index),
    y: (value) => scale.y(value),
  };
  paintPlots(plotView, indicator.plots, indicator.outputs, indicator.state.styles, (value) =>
    levelValue(indicator.params, value),
  );
};

/** Volume-like overlays: zero sits on the pane's floor, the tallest bar reaches `ownScale`. */
const floorScale = (scene: Scene, indicator: ComputedIndicator, share: number): PriceScale => {
  const { view } = scene;
  const { from, to } = view.time.visible();
  const extent = { low: 0, high: 0, above: -Infinity };
  indicatorExtent(indicator, extent, from, to);
  const scale = new PriceScale();
  scale.height = view.main.height;
  scale.max = (extent.high || 1) / share;
  return scale;
};

/** A miter limit that nobody uses. It marks the canvas state in which a chart type began to paint. */
const MARK = 1234.5;
/** More than one canvas state for every bar that fits on a screen. */
const MOST_OPEN = 10_000;

const paintMain = (canvas: CanvasRenderingContext2D, scene: Scene): void => {
  const { view, chartType } = scene;
  const last = scene.traded.at(-1);
  const { theme, time, main } = view;
  const visible = scene.indicators.filter((item) => item.state.visible && isMain(item));
  for (const indicator of visible)
    if (hasOwnScale(indicator))
      paintIndicator(
        canvas,
        scene,
        indicator,
        floorScale(scene, indicator, indicator.definition.ownScale!),
      );
  const { miterLimit } = canvas;
  canvas.miterLimit = MARK;
  canvas.save();
  canvas.miterLimit = miterLimit;
  scene.attempt(chartType, () =>
    chartType.paint({
      canvas,
      bars: view.bars,
      ...time.visible(),
      barSpacing: time.barSpacing,
      width: time.width,
      height: main.height,
      pixelRatio: scene.pixelRatio,
      theme,
      options: scene.chartTypeOptions,
      x: (index) => time.x(index),
      y: (price) => main.scale.y(price),
    }),
  );
  // One that throws may leave states of its own open. Their clip would hide the axes and the panes.
  for (let i = 0; i < MOST_OPEN && canvas.miterLimit !== MARK; i += 1) canvas.restore();
  canvas.miterLimit = miterLimit;
  for (const indicator of visible)
    if (!hasOwnScale(indicator)) paintIndicator(canvas, scene, indicator, main.scale);
  if (scene.lastPriceLine && last) {
    const { width, center } = sharpLine(scene.pixelRatio);
    const y = center(main.scale.y(last.close));
    canvas.save();
    canvas.strokeStyle = last.close >= last.open ? theme.up : theme.down;
    canvas.lineWidth = width;
    canvas.setLineDash([width, 3 * width]);
    canvas.beginPath();
    canvas.moveTo(0, y);
    canvas.lineTo(time.width, y);
    canvas.stroke();
    canvas.restore();
  }
  const paneView = view.paneView(main);
  for (const overlay of scene.overlays)
    scene.attempt(overlay, () => {
      for (const shape of overlay(paneView)) paintShape(canvas, shape, theme);
    });
  for (const { shapes } of placeMarkers(scene.markers, paneView))
    for (const shape of shapes) paintShape(canvas, shape, theme);
};

/**
 * Weights of the empty bars around the data, for as long as the bars' own weights stay the same.
 * Fully zoomed out there are thousands of them, and each takes two calendar lookups.
 */
const outsideWeights = new WeakMap<Uint8Array, Map<number, number>>();

/** Bar indexes with a label on the time axis. */
const timeTicks = (scene: Scene): { index: number; weight: number }[] => {
  const { view, weights, timezone } = scene;
  let outside = outsideWeights.get(weights);
  if (!outside) outsideWeights.set(weights, (outside = new Map()));
  const weightAt = (index: number): number => {
    if (index >= 0 && index < weights.length) return weights[index]!;
    let weight = outside.get(index);
    if (weight === undefined) {
      weight = tickWeight(view.timeAt(index - 1), view.timeAt(index), timezone);
      outside.set(index, weight);
    }
    return weight;
  };
  return selectTicks({
    from: Math.ceil(view.time.left),
    to: Math.floor(view.time.right),
    minGap: TIME_GAP / view.time.barSpacing,
    weightAt,
  }).map((index) => ({ index, weight: weightAt(index) }));
};

interface Tag {
  /** Center, from the top of the pane. */
  y: number;
  text: string;
  color: string;
}

/** Last values on the price axis. Those of an indicator are spread out to be read side by side. */
const paneTags = (scene: Scene, pane: Pane): Tag[] => {
  const { view } = scene;
  const last = scene.traded.at(-1);
  const { theme } = view;
  if (pane.id === "main" && last) {
    const color = last.close >= last.open ? theme.up : theme.down;
    return [{ y: pane.scale.y(last.close), text: axisText(view, pane, last.close), color }];
  }
  const indicator = scene.indicators.find((item) => item.state.id === pane.id);
  if (!indicator?.state.visible) return [];
  const tags = indicator.plots
    .flatMap((plot) => {
      const style = indicator.state.styles[plot.id];
      if (plot.kind !== "line" || style?.hidden) return [];
      const value = plotValue(indicator, plot, view.bars.length - 1);
      if (Number.isNaN(value)) return [];
      const color = resolveColor(theme, style?.color ?? plot.color);
      return [{ y: pane.scale.y(value), text: pane.format(value), color }];
    })
    .filter(({ y }) => y >= 0 && y <= pane.height)
    .sort((a, b) => a.y - b.y);
  // Down from the top edge, then back up from the bottom one.
  let floor = TAG_HEIGHT / 2;
  for (const tag of tags) {
    tag.y = Math.max(tag.y, floor);
    floor = tag.y + TAG_HEIGHT;
  }
  let ceiling = pane.height - TAG_HEIGHT / 2;
  for (const tag of tags.toReversed()) {
    tag.y = Math.min(tag.y, ceiling);
    ceiling = tag.y - TAG_HEIGHT;
  }
  return tags;
};

/** Paints everything but drawings and crosshair. Returns the price axis width the labels need. */
export const paintBase = (canvas: CanvasRenderingContext2D, scene: Scene): number => {
  const { view, locale, timezone } = scene;
  const last = scene.traded.at(-1);
  const { theme, time, plotHeight } = view;
  canvas.fillStyle = theme.background;
  canvas.fillRect(0, 0, view.width, view.height);
  if (!view.bars.length || time.width <= 0) return view.priceAxisWidth;

  const line = sharpLine(scene.pixelRatio);
  const vertical = timeTicks(scene);
  setAxisFont(canvas, view);
  const horizontal = view.panes.map((pane) => {
    const ticks = pane.scale.ticks(pane.id === "main" ? PRICE_GAP : 28, pane.minMove);
    return ticks.map((tick) => ({
      y: tick.y,
      text: unitText(view, pane, tick.value, tick.value),
    }));
  });
  let widest = last ? canvas.measureText(axisText(view, view.main, last.close)).width : 0;
  for (const ticks of horizontal)
    for (const { text } of ticks) widest = Math.max(widest, canvas.measureText(text).width);

  view.panes.forEach((pane, i) => {
    inPane(canvas, view, pane, () => {
      if (scene.grid) {
        canvas.beginPath();
        for (const { y } of horizontal[i]!) {
          canvas.moveTo(0, line.center(y));
          canvas.lineTo(time.width, line.center(y));
        }
        for (const { index } of vertical) {
          const x = line.center(time.x(index));
          canvas.moveTo(x, 0);
          canvas.lineTo(x, pane.height);
        }
        canvas.strokeStyle = theme.grid;
        canvas.lineWidth = line.width;
        canvas.stroke();
      }
      if (pane.id === "main") paintMain(canvas, scene);
      else {
        const indicator = scene.indicators.find((item) => item.state.id === pane.id);
        if (indicator?.state.visible) paintIndicator(canvas, scene, indicator, pane.scale);
      }
    });
  });

  canvas.fillStyle = theme.border;
  canvas.fillRect(line.start(time.width), 0, line.width, plotHeight);
  canvas.fillRect(0, line.start(plotHeight), view.width, line.width);
  for (const pane of view.panes.slice(1))
    canvas.fillRect(0, line.start(pane.top - SEPARATOR), view.width, line.width);

  setAxisFont(canvas, view);
  view.panes.forEach((pane, i) => {
    canvas.save();
    canvas.beginPath();
    canvas.rect(time.width, pane.top, view.priceAxisWidth, pane.height);
    canvas.clip();
    const tags = paneTags(scene, pane);
    // A label that a tag would cut through is left out.
    const covered = (y: number) => tags.some((tag) => Math.abs(tag.y - y) < (TAG_HEIGHT + 9) / 2);
    canvas.fillStyle = theme.muted;
    for (const { y, text } of horizontal[i]!)
      if (y > 6 && y < pane.height - 6 && !covered(y))
        canvas.fillText(text, time.width + 8, pane.top + y + 0.5);
    for (const { y, text, color } of tags)
      paintTag(canvas, view, pane.top + y, text, color, theme.background);
    canvas.restore();
  });

  canvas.save();
  canvas.beginPath();
  canvas.rect(0, plotHeight, view.width, TIME_AXIS_HEIGHT);
  canvas.clip();
  canvas.textAlign = "center";
  canvas.fillStyle = theme.muted;
  for (const { index, weight } of vertical) {
    const text = tickLabel(view.timeAt(index), weight, view.timeframe, timezone, locale);
    const x = time.x(index);
    // It may reach below the price axis. The rest of one that the left edge cuts would mislead.
    if (x >= canvas.measureText(text).width / 2)
      canvas.fillText(text, x, plotHeight + TIME_AXIS_HEIGHT / 2 + 1);
  }
  canvas.restore();
  return Math.ceil(widest) + 16;
};

const paintHandles = (
  canvas: CanvasRenderingContext2D,
  theme: Theme,
  handles: readonly Point[],
  locked: boolean,
): void => {
  canvas.strokeStyle = theme.accent;
  canvas.fillStyle = theme.background;
  canvas.lineWidth = locked ? 1 : 2;
  for (const { x, y } of handles) {
    canvas.beginPath();
    canvas.arc(x, y, locked ? 3 : 4.5, 0, Math.PI * 2);
    canvas.fill();
    canvas.stroke();
  }
};

/** Paints drawings and crosshair on their own layer, which follows the pointer. */
export const paintTop = (canvas: CanvasRenderingContext2D, scene: Scene): void => {
  const { view, crosshair, preview } = scene;
  const { theme, time, plotHeight } = view;
  canvas.clearRect(0, 0, view.width, view.height);
  if (!view.bars.length || time.width <= 0) return;

  const drawings = scene.drawings.filter((drawing) => !drawing.hidden);
  if (preview) drawings.push(preview);
  for (const pane of view.panes) {
    const own = drawings.filter((drawing) => drawing.pane === pane.id);
    if (!own.length) continue;
    const paneView = view.drawingView(pane);
    inPane(canvas, view, pane, () => {
      const active: { handles: readonly Point[]; locked: boolean }[] = [];
      for (const drawing of own)
        // The preview is a new object on every frame, so its tool answers for it.
        scene.attempt(drawing === preview ? drawingRegistry.get(drawing.type)! : drawing, () => {
          for (const shape of drawingShapes(drawing, paneView)) paintShape(canvas, shape, theme);
          if (drawing === preview || drawing.id === scene.selected || drawing.id === scene.hovered)
            active.push({ handles: drawingHandles(drawing, paneView), locked: drawing.locked });
        });
      for (const { handles, locked } of active) paintHandles(canvas, theme, handles, locked);
    });
  }

  if (!crosshair) return;
  const line = sharpLine(scene.pixelRatio);
  const x = line.center(time.x(crosshair.index));
  const across = crosshairLine(view, crosshair);
  // A price out of view would put the line on another pane.
  const level = across && across.y >= 0 && across.y <= across.pane.height ? across : null;
  canvas.save();
  canvas.beginPath();
  canvas.rect(0, 0, time.width, plotHeight);
  canvas.clip();
  canvas.beginPath();
  canvas.moveTo(x, 0);
  canvas.lineTo(x, plotHeight);
  if (level) {
    const y = line.center(level.pane.top + level.y);
    canvas.moveTo(0, y);
    canvas.lineTo(time.width, y);
  }
  canvas.strokeStyle = theme.crosshair;
  canvas.lineWidth = line.width;
  canvas.setLineDash([4, 4]);
  canvas.stroke();
  canvas.restore();

  setAxisFont(canvas, view);
  if (level) {
    const { pane, y, price } = level;
    paintTag(canvas, view, pane.top + y, axisText(view, pane, price), theme.label, theme.labelText);
  }
  const text = formatCrosshairTime(
    view.timeAt(crosshair.index),
    view.timeframe,
    scene.timezone,
    scene.locale,
  );
  const width = Math.ceil(canvas.measureText(text).width) + 14;
  const left = Math.min(Math.max(0, x - width / 2), Math.max(0, time.width - width));
  if (x < 0 || x > time.width) return;
  canvas.fillStyle = theme.label;
  canvas.beginPath();
  canvas.roundRect(left, plotHeight + 1, width, TIME_AXIS_HEIGHT - 5, [0, 0, 3, 3]);
  canvas.fill();
  canvas.fillStyle = theme.labelText;
  canvas.fillText(text, left + 7, plotHeight + (TIME_AXIS_HEIGHT - 3) / 2 + 0.5);
};
