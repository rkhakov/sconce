import type { Point } from "../types";
import type { PaneView } from "./types";

/** How far extended lines run past the pane edge, so a thick slanted end is not seen. */
export const OVERSHOOT = 8;

/** Where the line from `from` through `to` leaves the pane, or `to` when that is already behind it. */
export const extend = (from: Point, to: Point, view: PaneView): Point => {
  const run = to.x - from.x;
  const rise = to.y - from.y;
  const stepsTo = (start: number, step: number, size: number) =>
    step === 0 ? Infinity : ((step > 0 ? size + OVERSHOOT : -OVERSHOOT) - start) / step;
  const steps = Math.min(stepsTo(to.x, run, view.width), stepsTo(to.y, rise, view.height));
  return steps > 0 && Number.isFinite(steps)
    ? { x: to.x + run * steps, y: to.y + rise * steps }
    : to;
};
