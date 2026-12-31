import * as svechka from "../../src/index";
import * as ui from "../../src/ui/index";
import { drawingHandles } from "../../src/drawings/geometry";
import type { PaneView } from "../../src/drawings/types";
import { demoBars, demoFeed } from "../../examples/shared/demo-feed";
import { makeBars, START } from "../helpers";

/** What the tests find on `window` inside the page. */
const tools = {
  svechka,
  ui,
  demoBars,
  demoFeed,
  makeBars,
  START,
  /** Fills the container with a chart of 300 hourly bars unless told otherwise. */
  mount(options: svechka.ChartOptions = {}): svechka.Chart {
    const chart = new svechka.Chart(document.getElementById("c")!, {
      symbol: "BTC",
      timeframe: "1h",
      timezone: "UTC",
      locale: "en",
      theme: "light",
      ...(options.feed ? {} : { data: makeBars(300) }),
      ...options,
    });
    // Hands out the geometry of the main pane as of the last frame.
    chart.setOverlay("geometry", (view) => {
      window.view = view;
      return [];
    });
    chart.on("error", (error) => window.failures.push(error.message));
    chart.flush();
    return (window.subject = chart);
  },
  /** Handles of the only drawing, in page pixels. */
  handles: () =>
    drawingHandles(window.subject.drawings.list.at(-1)!, window.view).map(({ x, y }) => [x, y]),
  /** Points of the only drawing, in page pixels. */
  points: () =>
    window.subject.drawings.list
      .at(-1)!
      .points.map(({ time, price }) => [window.view.x(time), window.view.y(price)]),
  /** Whether anything is painted on the drawing layer inside a box. */
  inked(x: number, y: number, width = 1, height = 1): boolean {
    window.subject.flush();
    const canvas = window.subject.element.querySelectorAll("canvas")[1]!;
    const ratio = canvas.width / canvas.clientWidth;
    const { data } = canvas
      .getContext("2d")!
      .getImageData(x * ratio, y * ratio, Math.ceil(width * ratio), Math.ceil(height * ratio));
    return data.some((value) => value > 0);
  },
  /** Color of a pixel of the chart layer. */
  color(x: number, y: number): string {
    window.subject.flush();
    const canvas = window.subject.element.querySelector("canvas")!;
    const ratio = canvas.width / canvas.clientWidth;
    const [r, g, b] = canvas.getContext("2d")!.getImageData(x * ratio, y * ratio, 1, 1).data;
    return `${r},${g},${b}`;
  },
};

type Tools = typeof tools;
declare global {
  interface Window extends Tools {
    subject: svechka.Chart;
    layout: svechka.ChartLayout;
    view: PaneView;
    /** Messages of `error` events. */
    failures: string[];
    /** Whatever a test wants to look at later. */
    log: unknown[];
  }
}

Object.assign(window, tools, { failures: [], log: [] });
