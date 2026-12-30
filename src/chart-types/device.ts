import type { SeriesView } from "./types";

export type Surface = Omit<SeriesView, "options">;

/** Runs `draw` with one canvas unit per device pixel, so whole numbers land on pixel edges. */
export const inDevicePixels = ({ canvas, pixelRatio }: Surface, draw: () => void): void => {
  canvas.save();
  canvas.scale(1 / pixelRatio, 1 / pixelRatio);
  draw();
  canvas.restore();
};

/**
 * Maps a bar to its device pixel column when bars are packed tightly. Columns are counted from bar 0
 * and only that origin is rounded, so panning by part of a pixel shifts the picture as a whole and
 * never regroups the bars. In exchange a bar can sit up to one device pixel off.
 */
export const columnLocator = (view: Surface): ((index: number) => number) => {
  const origin = Math.round(view.x(0) * view.pixelRatio);
  const spacing = view.barSpacing * view.pixelRatio;
  return (index) => origin + Math.floor(index * spacing);
};
