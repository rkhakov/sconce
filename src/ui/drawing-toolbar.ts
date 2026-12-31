import type { Chart } from "../chart/chart";
import { drawingRegistry } from "../drawings/manager";
import type { Drawing } from "../drawings/types";
import type { Dash } from "../paint/shapes";
import { colorButton } from "./colors";
import { button, el, focusChart, setIcon, setLabel, setPressed } from "./dom";
import { dashOptions } from "./fields";
import { ICONS } from "./icons";
import type { Translate } from "./messages";
import { attachMenu } from "./panel";
import { openDrawingSettings } from "./settings";
import { hasText } from "./text-editor";

const line = (width: number, dash: Dash) => {
  const pattern = { solid: "", dashed: "5 4", dotted: "1 3" }[dash];
  return `<path stroke-width="${width}" stroke-linecap="butt" stroke-dasharray="${pattern}" d="M3 12h18"/>`;
};

const WIDTHS = [1, 2, 3, 4, 6, 8];

/** About how far a copy lands from the original, in pixels. */
const COPY_OFFSET = 24;

const duplicate = (chart: Chart, drawing: Drawing): void => {
  const view = chart.drawingView(drawing.pane);
  if (!view) return;
  const { type, pane, style } = drawing;
  const { barSpacing } = chart.getState();
  // Whole bars, so that every point moves by the same number of them.
  const dx = Math.max(1, Math.round(COPY_OFFSET / barSpacing)) * barSpacing;
  const points = drawing.points.map(({ time, price }) => ({
    time: view.timeAt(view.x(time) + dx),
    price: Number(view.priceAt(view.y(price) + COPY_OFFSET).toPrecision(8)),
  }));
  chart.drawings.select(chart.drawings.add({ type, pane, style, points }));
};

/** The controls for one drawing, and a function that shows its current state in them. */
const controlsFor = (chart: Chart, id: string, type: string, t: Translate) => {
  const { drawings, history } = chart;
  const now = () => drawings.get(id)!;
  /** For the buttons after which the toolbar goes away or belongs to another drawing. */
  const leaving = (action: () => void) => () => {
    focusChart(chart);
    action();
  };
  const { style: fields } = drawingRegistry.get(type)!;
  const elements: HTMLElement[] = [];
  /** A visit to the palette, with all its dragging, is one undo step. */
  let recoloring = false;
  const finish = () => {
    if (!recoloring) return;
    recoloring = false;
    history.commit();
  };
  const updates: ((drawing: Drawing) => void)[] = [];

  if (fields.color?.kind === "color") {
    const color = colorButton(
      t,
      t("Color"),
      String(now().style.color),
      (next) => {
        if (!recoloring) history.begin();
        recoloring = true;
        drawings.update(id, { style: { color: next } });
      },
      finish,
    );
    elements.push(color.element);
    updates.push(({ style }) => color.show(String(style.color)));
  }
  if (fields.width?.kind === "number") {
    const { min = 1, max = 8 } = fields.width;
    const width = button({ label: t("Width"), icon: ICONS.width });
    attachMenu(width, () => [
      {
        kind: "choices",
        items: WIDTHS.filter((value) => value >= min && value <= max).map((value) => ({
          label: `${value} px`,
          icon: line(value, "solid"),
          checked: now().style.width === value,
          run: () => drawings.update(id, { style: { width: value } }),
        })),
      },
    ]);
    elements.push(width);
  }
  if (fields.dash?.kind === "select") {
    const dash = button({ label: t("Line style"), icon: line(1.5, "solid") });
    attachMenu(dash, () => [
      {
        kind: "choices",
        items: dashOptions(t).map(({ value, label }) => ({
          label,
          icon: line(1.5, value),
          checked: now().style.dash === value,
          run: () => drawings.update(id, { style: { dash: value } }),
        })),
      },
    ]);
    elements.push(dash);
    updates.push(({ style }) => setIcon(dash, line(1.5, style.dash as Dash)));
  }
  if (elements.length) elements.push(el("span", { class: "svechka-separator" }));

  const lock = button({
    label: t("Lock"),
    icon: ICONS.unlock,
    click: () => drawings.update(id, { locked: !now().locked }),
  });
  const remove = button({
    label: t("Delete"),
    icon: ICONS.trash,
    click: leaving(() => drawings.remove(id)),
  });
  updates.push(({ locked }) => {
    setPressed(lock, locked);
    setLabel(lock, locked ? t("Unlock") : t("Lock"));
    setIcon(lock, locked ? ICONS.lock : ICONS.unlock);
    remove.disabled = locked;
  });
  elements.push(
    button({
      label: t("Settings"),
      icon: ICONS.settings,
      click: () => openDrawingSettings(chart, id, t),
    }),
    button({
      label: t("Duplicate"),
      icon: ICONS.duplicate,
      click: leaving(() => duplicate(chart, now())),
    }),
    button({
      label: t("Bring to front"),
      icon: ICONS.toFront,
      click: () => drawings.reorder(id, "front"),
    }),
    button({
      label: t("Send to back"),
      icon: ICONS.toBack,
      click: () => drawings.reorder(id, "back"),
    }),
    lock,
    button({
      label: t("Hide"),
      icon: ICONS.eye,
      click: leaving(() => {
        drawings.update(id, { hidden: true });
        drawings.select(null);
      }),
    }),
    remove,
  );
  return {
    elements,
    finish,
    update: (drawing: Drawing) => {
      for (const update of updates) update(drawing);
    },
  };
};

/** Quick controls over the chart for the selected drawing. A double click opens all settings. */
export const attachDrawingToolbar = (chart: Chart, t: Translate): (() => void) => {
  const element = el("div", {
    class: "svechka-toolbar",
    role: "group",
    "aria-label": t("Selected drawing"),
  });
  let shown: ({ id: string } & Omit<ReturnType<typeof controlsFor>, "elements">) | null = null;
  const close = () => {
    const last = shown;
    shown = null;
    last?.finish();
  };
  const refresh = () => {
    const { selected } = chart.drawings;
    const drawing = selected === null ? undefined : chart.drawings.get(selected);
    // A drawing of a tool that is not registered is kept but cannot be edited.
    if (!drawing || !drawingRegistry.get(drawing.type)) {
      close();
      element.remove();
      return;
    }
    if (shown?.id !== drawing.id) {
      close();
      const { elements, ...controls } = controlsFor(chart, drawing.id, drawing.type, t);
      element.replaceChildren(...elements);
      shown = { id: drawing.id, ...controls };
      chart.element.append(element);
    }
    shown.update(drawing);
  };
  const stop = [
    chart.on("selectionChange", refresh),
    chart.on("drawingsChange", refresh),
    chart.on("doubleClick", ({ drawing: id }) => {
      const drawing = id && chart.drawings.get(id);
      if (drawing && !hasText(drawing.type)) openDrawingSettings(chart, drawing.id, t);
    }),
  ];
  return () => {
    for (const off of stop) off();
    close();
    element.remove();
  };
};
