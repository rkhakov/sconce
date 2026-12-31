import type { Chart } from "../chart/chart";
import { drawingRegistry } from "../drawings/manager";
import type { Drawing } from "../drawings/types";
import { cssColor } from "./colors";
import { el } from "./dom";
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
    },
    blur: () => finish("commit"),
  });
  input.value = String(style.text);
  Object.assign(input.style, {
    font: `${style.bold ? 600 : 400} ${size}px / ${Math.round(size * 1.3)}px var(--svechka-font, inherit)`,
    color: cssColor(String(style.color ?? "text")),
  });
  // For browsers without `field-sizing`.
  const fit = () => {
    const lines = input.value.split("\n");
    input.rows = lines.length;
    input.cols = Math.max(6, ...lines.map((line) => line.length + 1));
  };
  const place = () => {
    const view = chart.paneView(pane);
    const top = chart.panes.find((candidate) => candidate.id === pane)?.top;
    if (!view || top === undefined) return;
    const { time, price } = points[0]!;
    input.style.translate = `${Math.round(view.x(time))}px ${Math.round(top + view.y(price))}px`;
  };

  const listeners = new AbortController();
  let done = false;
  const finish = (outcome: "commit" | "cancel") => {
    if (done) return;
    done = true;
    listeners.abort();
    for (const off of stop) off();
    input.remove();
    if (outcome === "commit" && (input.value.trim() || !isNew)) history.commit();
    else history.cancel();
  };
  const stop = [
    chart.on("stateChange", place),
    chart.on("rangeChange", place),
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
  fit();
  chart.element.append(input);
  place();
  input.focus({ preventScroll: true });
  input.select();
};

/** Opens the editor on a double click and right after a text was placed. */
export const attachTextEditor = (chart: Chart, t: Translate): (() => void) => {
  const surface = chart.element.querySelector<HTMLElement>(".svechka-surface")!;
  /** Drawings there were when a text tool pressed on the chart. */
  let before: readonly Drawing[] | null = null;
  const press = ({ button }: PointerEvent) => {
    const tool = chart.drawings.tool ?? "";
    // One with more points, such as an arrow, is a drawing of its own. Its text is only a label.
    if (button !== 0 || !hasText(tool) || drawingRegistry.get(tool)!.points > 1) return;
    chart.history.begin();
    before ??= chart.drawings.list;
  };
  // The press moves the focus to the chart. The click comes after that.
  const release = () => {
    if (!before) return;
    const known = new Set(before.map((drawing) => drawing.id));
    before = null;
    const placed = chart.drawings.list.find((drawing) => !known.has(drawing.id));
    if (placed?.style.text === "") editText(chart, placed, t, true);
    else chart.history.commit();
  };
  surface.addEventListener("pointerdown", press, { capture: true });
  surface.addEventListener("click", release);
  const stop = chart.on("doubleClick", ({ drawing: id }) => {
    const drawing = id && chart.drawings.get(id);
    if (drawing && hasText(drawing.type)) editText(chart, drawing, t, false);
  });
  return () => {
    stop();
    surface.removeEventListener("pointerdown", press, { capture: true });
    surface.removeEventListener("click", release);
  };
};
