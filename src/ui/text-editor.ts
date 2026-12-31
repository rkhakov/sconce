import type { Chart } from "../chart/chart";
import { drawingRegistry } from "../drawings/manager";
import type { Drawing } from "../drawings/types";
import { DEFAULT_FONT } from "../view/theme";
import { cssColor } from "./colors";
import { el, focusChart, perFrame } from "./dom";
import type { Translate } from "./messages";

/** Tools that can write on the chart have a text called `text`, like the built-in one. */
export const hasText = (type: string): boolean =>
  drawingRegistry.get(type)?.style.text?.kind === "text";

/**
 * Edits the text of a drawing in place. All typing is one undo step. For a new text that step began
 * with its placement, so that cancelling or leaving it empty leaves nothing behind.
 */
const editText = (chart: Chart, drawing: Drawing, t: Translate, isNew: boolean): void => {
  const { history, drawings } = chart;
  const { id, style, pane, points } = drawing;
  history.begin();

  const size = Number(style.size ?? 14);
  const input = el("textarea", {
    class: "svechka-editor",
    rows: 1,
    "aria-label": t("Text"),
    placeholder: t("Text"),
    input: () => {
      fit();
      drawings.update(id, { style: { text: input.value } });
    },
    keydown: (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.isComposing) return;
      if (event.key === "Escape") finish("cancel");
      else if (event.key === "Enter" && !event.shiftKey) finish("commit");
      else return;
      event.preventDefault();
      // The field is gone. On the page the shortcuts would not work.
      focusChart(chart);
    },
    blur: () => finish("commit"),
  });
  input.value = String(style.text);
  Object.assign(input.style, {
    font: `${style.bold ? 600 : 400} ${size}px / ${Math.round(size * 1.3)}px var(--svechka-font, ${DEFAULT_FONT})`,
    color: cssColor(String(style.color ?? "text")),
  });
  // For browsers without `field-sizing`.
  const fit = () => {
    const lines = input.value.split("\n");
    input.rows = lines.length;
    input.cols = Math.max(6, ...lines.map((line) => line.length + 1));
  };
  const place = () => {
    const view = chart.drawingView(pane);
    const top = chart.panes.find((candidate) => candidate.id === pane)?.top;
    if (!view || top === undefined) return;
    const { time, price } = points[0]!;
    const x = Math.round(view.x(time));
    input.style.translate = `${x}px ${Math.round(top + view.y(price))}px`;
    // A longer line scrolls inside the field. Its `min-width` wins when there is less room.
    input.style.maxWidth = `${Math.max(0, view.width - x)}px`;
  };
  // The chart fits its price axis when it paints. A frame asked for now runs after that.
  const follow = perFrame(place);

  const surface = chart.element.querySelector<HTMLElement>(".svechka-surface")!;
  const listeners = new AbortController();
  let done = false;
  const finish = (outcome: "commit" | "cancel") => {
    if (done) return;
    done = true;
    listeners.abort();
    follow.cancel();
    for (const off of stop) off();
    input.remove();
    if (outcome === "commit" && (input.value.trim() || !isNew)) history.commit();
    else history.cancel();
  };
  const stop = [
    chart.on("stateChange", follow.request),
    chart.on("rangeChange", follow.request),
    // Before the chart turns to the drawings of another market.
    chart.on("barsChange", ({ length }) => {
      if (!length) finish("commit");
    }),
    chart.on("destroy", () => finish("cancel")),
  ];
  // Before the chart sees the press, which may place the next text.
  window.addEventListener(
    "pointerdown",
    (event) => {
      if (!event.composedPath().includes(input)) finish("commit");
    },
    { capture: true, signal: listeners.signal },
  );
  // After a tap the browser sends the events of a mouse, which would move the focus to the chart.
  surface.addEventListener("mousedown", (event) => event.preventDefault(), {
    signal: listeners.signal,
  });
  fit();
  chart.element.append(input);
  place();
  input.focus({ preventScroll: true });
  input.select();
};

/** Opens the editor on a double click and right after a text was placed. */
export const attachTextEditor = (chart: Chart, t: Translate): (() => void) => {
  const surface = chart.element.querySelector<HTMLElement>(".svechka-surface")!;
  /** The drawings before the chart handled a release, while a text tool was in hand. */
  let before: readonly Drawing[] | null = null;
  // The chart places the text on release, between these two.
  const release = () => {
    const tool = chart.drawings.tool ?? "";
    // One with more points, such as an arrow, is a drawing of its own. Its text is only a label.
    if (!hasText(tool) || drawingRegistry.get(tool)!.points > 1) return;
    chart.history.begin();
    before = chart.drawings.list;
  };
  const released = () => {
    if (!before) return;
    const known = new Set(before.map((drawing) => drawing.id));
    before = null;
    const placed = chart.drawings.list.find((drawing) => !known.has(drawing.id));
    if (placed) editText(chart, placed, t, true);
    else chart.history.commit();
  };
  surface.addEventListener("pointerup", release, { capture: true });
  surface.addEventListener("pointerup", released);
  const stop = chart.on("doubleClick", ({ drawing: id }) => {
    const drawing = id && chart.drawings.get(id);
    if (drawing && hasText(drawing.type)) editText(chart, drawing, t, false);
  });
  return () => {
    stop();
    surface.removeEventListener("pointerup", release, { capture: true });
    surface.removeEventListener("pointerup", released);
  };
};
