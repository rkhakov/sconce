import type { Chart } from "../chart/chart";
import { lastAtOrBefore } from "../data/time-index";
import type { IndicatorDefinition, Plot } from "../indicators/types";
import { plotValue, type ComputedIndicator } from "../indicators/manager";
import { isColored } from "../paint/plots";
import type { IndicatorState } from "../state/types";
import { formatCompact, formatPrice } from "../view/format";
import { adoptStyles } from "../styles";
import { cssColor } from "./colors";
import { button, el, focusChart, perFrame, setIcon, setLabel, setText } from "./dom";
import { ICONS } from "./icons";
import { translator, type Messages, type Translate } from "./messages";
import { openIndicatorSettings } from "./settings";
import { UI_STYLES } from "./styles";
import { timeframeText } from "./timeframes";

/** Space for a value that keeps the width of the longest text it has shown. */
const valueSlot = (label: string) => {
  const text = el("span", { "aria-hidden": true });
  const spoken = el("span", { class: "svechka-spoken" });
  const element = el("span", { class: "svechka-value", title: label }, text, spoken);
  let widest = 0;
  return {
    element,
    show: (value: string, color: string) => {
      setText(text, value);
      setText(spoken, `${label} ${value}`);
      if (element.style.color !== color) element.style.color = color;
      if (value.length <= widest) return;
      widest = value.length;
      element.style.minWidth = `${widest}ch`;
    },
  };
};

type ValuePlot = Exclude<Plot, { kind: "fill" | "level" }>;

const isValuePlot = (plot: Plot): plot is ValuePlot =>
  plot.kind !== "fill" && plot.kind !== "level";

const plotColor = (indicator: ComputedIndicator, plot: ValuePlot, index: number): string => {
  const style = indicator.state.styles[plot.id];
  if (plot.kind !== "histogram") return style?.color ?? plot.color;
  const output = indicator.outputs[plot.id];
  const pick = output && isColored(output) ? (output.colors[index - (plot.offset ?? 0)] ?? 0) : 0;
  return style?.colors?.[pick] ?? plot.colors[pick]!;
};

/**
 * Mixed with the text color, and without the opacity of a token such as `up/50`, so that light plot
 * colors stay readable as text.
 */
const readable = (color: string) =>
  `color-mix(in oklab, ${cssColor(color.replace(/^(\w+)\/.*/, "$1"))} 62%, var(--_text))`;

/**
 * What tells two indicators of a kind apart: numbers, and choices that were changed. Left out are
 * the values of guide levels and numbers listed after a switch that is off.
 */
const describeParams = (
  t: Translate,
  { params }: IndicatorDefinition,
  { params: values, timeframe }: IndicatorState,
  plots: readonly Plot[],
): string => {
  const levels = plots.map((plot) => (plot.kind === "level" ? plot.value : null));
  const parts: string[] = [];
  let used = true;
  for (const [key, field] of Object.entries(params)) {
    const value = values[key] ?? field.default;
    if (field.kind === "boolean") used = value as boolean;
    else if (field.kind === "number" && used && !levels.includes(key)) parts.push(String(value));
    else if (field.kind === "select" && value !== field.default)
      parts.push(t(field.options.find((option) => option.value === value)?.label ?? ""));
  }
  if (timeframe) parts.push(timeframeText(t, timeframe));
  return parts.join(" ");
};

const formatValue = (chart: Chart, indicator: ComputedIndicator, value: number): string => {
  if (Number.isNaN(value)) return "–";
  const { definition, state } = indicator;
  const { locale } = chart.settings;
  if (state.pane === "own") return chart.paneView(state.id)?.formatPrice(value) ?? "";
  if (definition.compact) return formatCompact(value, locale);
  const { precision } = definition;
  return precision === undefined ? chart.formatPrice(value) : formatPrice(value, precision, locale);
};

/** Name, parameters, values and buttons of one indicator. */
const indicatorRow = (chart: Chart, id: string, t: Translate) => {
  const { indicators } = chart;
  const swatch = el("span", { class: "svechka-line" });
  const name = el("span", { class: "svechka-legend-name" });
  const params = el("span", { class: "svechka-legend-params" });
  const values = el("span", { class: "svechka-legend-values" });
  const hide = button({
    label: t("Hide"),
    icon: ICONS.eye,
    click: () => indicators.update(id, { visible: !indicators.get(id)!.visible }),
  });
  const actions = el(
    "span",
    { class: "svechka-legend-actions" },
    hide,
    button({
      label: t("Settings"),
      icon: ICONS.settings,
      click: () => openIndicatorSettings(chart, id, t),
    }),
    button({ label: t("Remove"), icon: ICONS.trash, click: () => indicators.remove(id) }),
  );
  const title = el("span", { class: "svechka-legend-title" }, swatch, name, params, actions);
  const element = el("div", { class: "svechka-legend-row", role: "group" }, title, values);
  let slots: { ids: string; list: ReturnType<typeof valueSlot>[] } = { ids: "", list: [] };
  let wasVisible = true;

  return {
    element,
    update: (indicator: ComputedIndicator, index: number) => {
      const { definition, state, plots } = indicator;
      const shown = plots.filter(isValuePlot).filter((plot) => !state.styles[plot.id]?.hidden);
      setText(name, t(definition.shortName));
      setText(params, describeParams(t, definition, state, plots));
      element.ariaLabel = `${t(definition.name)} ${params.textContent}`.trim();
      title.title = t(definition.name);
      if (wasVisible !== state.visible) {
        wasVisible = state.visible;
        element.toggleAttribute("data-hidden", !wasVisible);
        setIcon(hide, wasVisible ? ICONS.eye : ICONS.eyeOff);
        setLabel(hide, wasVisible ? t("Hide") : t("Show"));
      }
      const ids = shown.map((plot) => plot.id).join();
      if (ids !== slots.ids) {
        slots = { ids, list: shown.map((plot) => valueSlot(t(plot.label))) };
        values.replaceChildren(...slots.list.map((slot) => slot.element));
      }
      const main = shown.find((plot) => plot.kind === "line") ?? shown[0];
      swatch.style.backgroundColor = main ? cssColor(plotColor(indicator, main, index)) : "";
      if (state.visible)
        shown.forEach((plot, i) =>
          slots.list[i]!.show(
            formatValue(chart, indicator, plotValue(indicator, plot, index)),
            readable(plotColor(indicator, plot, index)),
          ),
        );
    },
  };
};

/** Symbol, timeframe and the prices of one bar. */
const priceRow = (chart: Chart, t: Translate) => {
  const symbol = el("span", { class: "svechka-legend-symbol" });
  const timeframe = el("span", { class: "svechka-legend-params" });
  const prices = [
    { key: "open", letter: t("O"), slot: valueSlot(t("Open")) },
    { key: "high", letter: t("H"), slot: valueSlot(t("High")) },
    { key: "low", letter: t("L"), slot: valueSlot(t("Low")) },
    { key: "close", letter: t("C"), slot: valueSlot(t("Close")) },
  ] as const;
  const change = valueSlot(t("Change"));
  const percent = valueSlot(t("Change, %"));
  change.element.classList.add("svechka-change");
  const values = el(
    "span",
    { class: "svechka-legend-values" },
    ...prices.map(({ key, letter, slot }) =>
      el(
        "span",
        { class: `svechka-price svechka-price-${key}` },
        el("span", { class: "svechka-letter", "aria-hidden": true }, letter),
        slot.element,
      ),
    ),
    change.element,
    percent.element,
  );
  const element = el(
    "div",
    { class: "svechka-legend-row", role: "group", "aria-label": t("Prices") },
    el("span", { class: "svechka-legend-title" }, symbol, timeframe),
    values,
  );
  return {
    element,
    update: (index: number) => {
      setText(symbol, chart.symbol);
      setText(timeframe, timeframeText(t, chart.timeframe));
      const bar = chart.displayedBars[index];
      values.hidden = !bar;
      if (!bar) return;
      const before = chart.displayedBars[index - 1]?.close ?? bar.open;
      const color = readable(bar.close >= bar.open ? "up" : "down");
      for (const { key, slot } of prices) slot.show(chart.formatPrice(bar[key]), color);
      const difference = bar.close - before;
      const sign = difference > 0 ? "+" : "";
      const share = (before ? difference / Math.abs(before) : 0).toLocaleString(
        chart.settings.locale,
        { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 },
      );
      const direction = readable(difference >= 0 ? "up" : "down");
      change.show(`${sign}${chart.formatPrice(difference)}`, direction);
      percent.show(`${sign}${share}`, direction);
    },
  };
};

/** Loading, no data, or what went wrong. */
const statusNote = (chart: Chart, t: Translate) => {
  const element = el("div", { class: "svechka-status", role: "status" });
  let shown = "";
  return {
    element,
    update: () => {
      const { status } = chart;
      const kind = status.kind === "ready" && !chart.bars.length ? "empty" : status.kind;
      const key = status.kind === "error" ? `error ${status.error.message}` : kind;
      if (key === shown) return;
      shown = key;
      element.dataset.kind = kind;
      if (status.kind === "error")
        element.replaceChildren(
          el("strong", {}, t("Could not load the data")),
          el("span", { class: "svechka-status-detail" }, status.error.message),
          el(
            "button",
            {
              type: "button",
              class: "svechka-secondary",
              click: () => {
                focusChart(chart);
                chart.reload();
              },
            },
            t("Retry"),
          ),
        );
      else if (kind === "loading")
        element.replaceChildren(
          el("span", { class: "svechka-spinner", "aria-hidden": true }),
          t("Loading…"),
        );
      else element.replaceChildren(...(kind === "empty" ? [t("No data")] : []));
    },
  };
};

/**
 * Shows prices, indicator values and the loading state in the corner of a chart. Returns the
 * function that removes it. A `Workspace` does this for each of its charts.
 */
export const attachLegend = (
  chart: Chart,
  { messages }: { messages?: Messages } = {},
): (() => void) => {
  const t = translator(messages);
  const root = el("div", { class: "svechka-legend" });
  let prices = priceRow(chart, t);
  const status = statusNote(chart, t);
  const rows = new Map<string, ReturnType<typeof indicatorRow>>();
  const panes = new Map<string, HTMLElement>();
  let structure: string | null = null;
  let crosshair: number | null = null;

  /** Puts every row into its pane, when indicators came, went or moved. */
  const arrange = (computed: readonly ComputedIndicator[]) => {
    const next = computed.map(({ state }) => `${state.id} ${state.pane}`).join();
    if (next === structure) return;
    structure = next;
    // A row that moves loses the focus.
    const focused = root.querySelector<HTMLElement>(":focus");
    for (const id of rows.keys())
      if (!computed.some(({ state }) => state.id === id)) rows.delete(id);
    panes.clear();
    panes.set("main", el("div", { class: "svechka-legend-pane" }, prices.element));
    for (const { state } of computed) {
      const row = rows.get(state.id) ?? indicatorRow(chart, state.id, t);
      rows.set(state.id, row);
      if (state.pane === "own") panes.set(state.id, el("div", { class: "svechka-legend-pane" }));
      panes.get(state.pane === "own" ? state.id : "main")!.append(row.element);
    }
    root.replaceChildren(...panes.values(), status.element);
    if (focused?.isConnected) focused.focus({ preventScroll: true });
    else if (focused) focusChart(chart);
  };

  const refresh = () => {
    const bars = chart.displayedBars;
    const pointed = crosshair === null ? -1 : lastAtOrBefore(bars, crosshair);
    const index = pointed < 0 ? bars.length - 1 : pointed;
    const computed = chart.indicators.computed();
    arrange(computed);
    // Up to the price axis.
    root.style.width = `${chart.paneView()!.width}px`;
    for (const { id, top, height } of chart.panes) {
      const pane = panes.get(id);
      if (!pane) continue;
      pane.style.top = `${top}px`;
      pane.style.height = `${height}px`;
    }
    prices.update(index);
    for (const indicator of computed) rows.get(indicator.state.id)!.update(indicator, index);
    status.update();
    status.element.style.height = `${chart.panes[0]!.height}px`;
  };
  const frame = perFrame(refresh);

  chart.element.append(root);
  adoptStyles(chart.element, UI_STYLES);
  refresh();
  const stop = [
    chart.on("marketChange", () => {
      // New rows, because the width kept for values fits the prices of the last symbol.
      prices = priceRow(chart, t);
      rows.clear();
      structure = null;
      frame.request();
    }),
    chart.on("crosshair", (at) => {
      crosshair = at?.time ?? null;
      frame.request();
    }),
    ...(
      [
        "symbolInfoChange",
        "statusChange",
        "barsChange",
        "indicatorsChange",
        "settingsChange",
        "panesChange",
        // Zooming changes how many decimals a pane shows.
        "rangeChange",
      ] as const
    ).map((event) => chart.on(event, frame.request)),
  ];
  return () => {
    for (const off of stop) off();
    frame.cancel();
    root.remove();
  };
};
