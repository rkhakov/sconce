import type { Chart } from "../chart/chart";
import { shortcutKey } from "../keys";
import { ChartLayout } from "../layout/layout";
import { adoptStyles } from "../styles";
import { el, focusChart, perFrame } from "./dom";
import { createDrawingBar } from "./drawing-bar";
import { attachDrawingToolbar } from "./drawing-toolbar";
import { attachLegend } from "./legend";
import { translator } from "./messages";
import { UI_STYLES } from "./styles";
import { attachTextEditor } from "./text-editor";
import { createTopBar } from "./top-bar";
import type { WorkspaceOptions } from "./types";

/** Keys that the chart handles itself when it has the focus, for when a toolbar button has it. */
const handleKey = (event: KeyboardEvent, chart: Chart): void => {
  const { drawings, history } = chart;
  const target = event.target as Element;
  if (event.defaultPrevented || !target.matches(".svechka-button")) return;
  if (target.closest(".svechka-dialog, .svechka-panel")) return;
  const command = event.ctrlKey || event.metaKey;
  const key = shortcutKey(event);
  if (command && key === "z" && !event.shiftKey) history.undo();
  else if (command && (key === "z" || key === "y")) history.redo();
  else if (key === "escape" && drawings.tool) drawings.setTool(null);
  else if (key === "escape" && drawings.selected) drawings.select(null);
  else if ((key === "delete" || key === "backspace") && drawings.selected) {
    if (!drawings.get(drawings.selected)?.locked) drawings.remove(drawings.selected);
  } else return;
  event.preventDefault();
  if (!target.isConnected) focusChart(chart);
};

/**
 * Charts with toolbars, dialogs and legends around them, built on nothing but the public `Chart` and
 * `ChartLayout`. State and events are on `layout`.
 */
export class Workspace {
  /** Root element. It fills its container. */
  readonly element: HTMLElement;
  readonly layout: ChartLayout;

  constructor(container: HTMLElement, options: WorkspaceOptions = {}) {
    const { topBar, drawingBar = true, legend = true, messages, onChart } = options;
    const t = translator(messages);
    const stage = el("div", { class: "svechka-stage" });
    const body = el("div", { class: "svechka-body" }, stage);
    this.element = el("div", { class: "svechka-ui" }, body);
    container.append(this.element);
    adoptStyles(this.element, UI_STYLES);

    let layout: ChartLayout | undefined;
    try {
      layout = new ChartLayout(stage, {
        ...options,
        onChart: (chart) => {
          const detach = [
            ...(legend ? [attachLegend(chart, { messages })] : []),
            attachDrawingToolbar(chart, t),
            attachTextEditor(chart, t),
            // A tool is in hand on every chart. Once one has used it, the others put it down.
            // There is no layout yet when `onChart` selects something in the first charts.
            chart.on("selectionChange", ({ tool }) => {
              if (tool === null)
                for (const { drawings } of layout?.charts ?? []) drawings.setTool(null);
            }),
            onChart?.(chart),
          ];
          return () => {
            for (const off of detach) off?.();
          };
        },
      });
    } catch (cause) {
      // Refused for a wrong option or state.
      this.element.remove();
      throw cause;
    }
    this.layout = layout;

    const top =
      topBar === false || topBar?.length === 0
        ? null
        : createTopBar({ root: this.element, layout, options, t });
    const side = drawingBar ? createDrawingBar(layout, t) : null;
    if (top) this.element.prepend(top.element);
    if (side) body.prepend(side.element);

    const refresh = () => {
      const { theme } = layout.active.settings;
      this.element.style.colorScheme = theme === "auto" ? "" : theme;
      top?.refresh();
      side?.refresh();
    };
    const frame = perFrame(refresh);
    let unfollow: (() => void)[] = [];
    const follow = (active: Chart) => {
      for (const off of unfollow) off();
      unfollow = (
        [
          "stateChange",
          "settingsChange",
          "symbolInfoChange",
          "statusChange",
          "selectionChange",
        ] as const
      ).map((event) => active.on(event, frame.request));
      for (const chart of layout.charts) if (chart !== active) chart.drawings.select(null);
      // A drawing begun in the chart before is dropped, but the tool stays in hand.
      const { tool } = active.drawings;
      if (tool)
        for (const next of [null, tool])
          for (const { drawings } of layout.charts) drawings.setTool(next);
      refresh();
    };
    layout.on("activeChange", follow);
    layout.on("layoutChange", frame.request);
    layout.on("destroy", frame.cancel);
    follow(layout.active);

    this.element.addEventListener("keydown", (event) => handleKey(event, layout.active));
  }

  /** Removes the workspace and its charts from the page. */
  destroy(): void {
    this.layout.destroy();
    this.element.remove();
  }
}
