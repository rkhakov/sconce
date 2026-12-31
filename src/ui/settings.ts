import { chartTypeRegistry } from "../chart-types/registry";
import type { Chart } from "../chart/chart";
import { timeframeMs } from "../data/timeframe";
import { drawingRegistry } from "../drawings/manager";
import { fieldDefaults, type FieldValue, type Fields } from "../fields";
import { indicatorRegistry } from "../indicators/manager";
import type { Plot } from "../indicators/types";
import type { PlotStyle } from "../state/types";
import type { Timeframe } from "../types";
import { colorButton } from "./colors";
import { openDialog } from "./dialog";
import { el } from "./dom";
import { checkbox, dashOptions, fieldRows, numberInput, selectInput } from "./fields";
import type { Translate } from "./messages";
import { DEFAULT_TIMEFRAMES, sortTimeframes, timeframeText } from "./timeframes";

interface SettingsOptions {
  chart: Chart;
  t: Translate;
  title: string;
  /** Whether what is being set up is still there. The host may open another symbol or state. */
  exists: () => boolean;
  /** Sections for the current values. Runs again after a reset. */
  render: () => readonly HTMLElement[];
  reset: () => void;
  accept?: () => void;
  /** Cancel, Escape and the close button. */
  cancel: () => void;
}

/** Changes show on the chart at once; the dialog decides whether they stay. */
const openSettings = (options: SettingsOptions) => {
  const { chart, t, title, exists, render, reset, accept, cancel } = options;
  let accepted = false;
  const body = el("div", { class: "svechka-dialog-body" }, ...render());
  const form = el(
    "form",
    {
      class: "svechka-settings",
      novalidate: true,
      submit: (event: SubmitEvent) => {
        event.preventDefault();
        accepted = true;
        dialog.close();
      },
    },
    body,
    el(
      "div",
      { class: "svechka-dialog-footer" },
      el(
        "button",
        {
          type: "button",
          class: "svechka-secondary svechka-reset",
          click: () => {
            reset();
            body.replaceChildren(...render());
          },
        },
        t("Reset to defaults"),
      ),
      el(
        "button",
        { type: "button", class: "svechka-secondary", click: () => dialog.close() },
        t("Cancel"),
      ),
      el("button", { type: "submit", class: "svechka-primary" }, t("OK")),
    ),
  );
  const dialog = openDialog({
    host: chart.element,
    title,
    t,
    content: [form],
    closed: () => {
      stop();
      if (accepted) accept?.();
      else cancel();
    },
  });
  const stop = chart.on("stateChange", () => {
    if (!exists()) dialog.close();
  });
  dialog.classList.add("svechka-live");
  // On a phone that would open the keyboard over the settings.
  if (!matchMedia("(pointer: coarse)").matches)
    body.querySelector<HTMLElement>("input, select, textarea, button")?.focus();
};

const section = (title: string, rows: readonly HTMLElement[]): HTMLElement[] =>
  rows.length ? [el("h3", { class: "svechka-section" }, title), ...rows] : [];

const plotColors = (plot: Plot, style: PlotStyle): readonly string[] => {
  switch (plot.kind) {
    case "histogram":
      return plot.colors.map((color, i) => style.colors?.[i] ?? color);
    case "fill": {
      const above = style.colors?.[0] ?? plot.color;
      return plot.colorBelow ? [above, style.colors?.[1] ?? plot.colorBelow] : [above];
    }
    default:
      return [style.color ?? plot.color];
  }
};

/** One plot of an indicator: shown or not, colors, width and dash. */
const plotRow = (
  t: Translate,
  plot: Plot,
  initial: PlotStyle,
  change: (style: PlotStyle) => void,
): HTMLElement => {
  let style = initial;
  const set = (patch: PlotStyle) => change((style = { ...style, ...patch }));
  const several = plot.kind === "histogram" || plot.kind === "fill";
  const name = t(plot.label);
  const colors = plotColors(plot, style);
  const swatches = colors.map((color, i) => {
    const label =
      colors.length > 1 ? t("{name}: color {n}", { name, n: i + 1 }) : t("{name}: color", { name });
    return colorButton(t, label, color, (next) =>
      set(
        several
          ? { colors: plotColors(plot, style).map((old, at) => (at === i ? next : old)) }
          : { color: next },
      ),
    ).element;
  });
  const extras: HTMLElement[] = [];
  if (!several) {
    const width = style.width ?? ("width" in plot ? plot.width : undefined);
    const fallback = { line: 1.5, dots: 3, level: 1 }[plot.kind];
    const input = numberInput({ min: 0.5, max: 10, step: 0.5 }, width ?? fallback, (next) =>
      set({ width: next }),
    );
    input.setAttribute("aria-label", t("{name}: width", { name }));
    extras.push(input);
  }
  if (plot.kind === "line" || plot.kind === "level") {
    const dash = style.dash ?? plot.dash ?? (plot.kind === "level" ? "dashed" : "solid");
    const select = selectInput(dashOptions(t), dash, (next) => set({ dash: next }));
    select.setAttribute("aria-label", t("{name}: line style", { name }));
    extras.push(select);
  }
  return el(
    "div",
    { class: "svechka-row svechka-plot-row" },
    el(
      "label",
      { class: "svechka-row-label" },
      checkbox(!style.hidden, (shown) => set({ hidden: !shown })),
      name,
    ),
    ...swatches,
    ...extras,
  );
};

export const openIndicatorSettings = (chart: Chart, id: string, t: Translate): void => {
  const { history, indicators } = chart;
  const definition = indicatorRegistry.get(indicators.get(id)!.type)!;

  const plotsNow = () => indicators.computed().find(({ state }) => state.id === id)?.plots ?? [];
  const plotRows = (plots: readonly Plot[]) =>
    section(
      t("Style"),
      plots.map((plot) =>
        plotRow(t, plot, indicators.get(id)!.styles[plot.id] ?? {}, (style) =>
          indicators.update(id, { styles: { [plot.id]: style } }),
        ),
      ),
    );
  const render = () => {
    const state = indicators.get(id)!;
    let plots = plotsNow();
    const styles = el("div", {}, ...plotRows(plots));
    const inputs = fieldRows(t, definition.params, state.params, (key, value) => {
      indicators.update(id, { params: { [key]: value } });
      // Some inputs add or remove plots.
      const next = plotsNow();
      if (next.map((plot) => plot.id).join() === plots.map((plot) => plot.id).join()) return;
      plots = next;
      styles.replaceChildren(...plotRows(plots));
    });
    const longer = DEFAULT_TIMEFRAMES.filter(
      (timeframe) => timeframeMs(timeframe) > timeframeMs(chart.timeframe),
    );
    const timeframe = selectInput<Timeframe | "">(
      [
        { value: "", label: t("Same as the chart") },
        ...sortTimeframes([...longer, ...(state.timeframe ? [state.timeframe] : [])]).map(
          (value) => ({ value, label: timeframeText(t, value) }),
        ),
      ],
      state.timeframe ?? "",
      (value) => indicators.update(id, { timeframe: value || null }),
    );
    const pane = selectInput(
      [
        { value: "main", label: t("Over the candles") },
        { value: "own", label: t("In its own pane") },
      ],
      state.pane,
      (value) => indicators.update(id, { pane: value }),
    );
    const row = (label: string, control: HTMLElement) =>
      el(
        "label",
        { class: "svechka-row" },
        el("span", { class: "svechka-row-label" }, label),
        control,
      );
    return [
      ...section(t("Inputs"), inputs),
      styles,
      ...section(t("Display"), [row(t("Calculate on"), timeframe), row(t("Placement"), pane)]),
    ];
  };

  history.begin();
  openSettings({
    chart,
    t,
    title: t(definition.name),
    exists: () => indicators.get(id) !== undefined,
    render,
    reset: () =>
      indicators.update(id, {
        params: fieldDefaults(definition.params),
        // Styles are merged by plot, so each one is replaced by an empty one.
        styles: Object.fromEntries(
          Object.keys(indicators.get(id)!.styles).map((plot) => [plot, {}]),
        ),
        pane: definition.placement === "overlay" ? "main" : "own",
        timeframe: null,
      }),
    accept: () => history.commit(),
    cancel: () => history.cancel(),
  });
};

/** What the user typed onto the chart is content, not a setting: a reset leaves it alone. */
const isContent = (field: Fields[string]) => field.kind === "text" && field.default === "";

export const openDrawingSettings = (chart: Chart, id: string, t: Translate): void => {
  const { history, drawings } = chart;
  const definition = drawingRegistry.get(drawings.get(id)!.type)!;
  history.begin();
  openSettings({
    chart,
    t,
    title: t(definition.name),
    exists: () => drawings.get(id) !== undefined,
    render: () =>
      fieldRows(t, definition.style, drawings.get(id)!.style, (key, value) =>
        drawings.update(id, { style: { [key]: value } }),
      ),
    reset: () =>
      drawings.update(id, {
        style: Object.fromEntries(
          Object.entries(definition.style)
            .filter(([, field]) => !isContent(field))
            .map(([key, field]) => [key, field.default]),
        ),
      }),
    accept: () => history.commit(),
    cancel: () => history.cancel(),
  });
};

export const openChartTypeSettings = (chart: Chart, type: string, t: Translate): void => {
  const definition = chartTypeRegistry.get(type)!;
  const before = chart.getChartTypeOptions(type);
  const set = (options: Record<string, FieldValue>) => chart.setChartTypeOptions(type, options);
  openSettings({
    chart,
    t,
    title: t(definition.name),
    exists: () => true,
    render: () =>
      fieldRows(t, definition.options, chart.getChartTypeOptions(type), (key, value) =>
        set({ [key]: value }),
      ),
    reset: () => set(fieldDefaults(definition.options)),
    cancel: () => set(before),
  });
};
