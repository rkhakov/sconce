import { parseFieldValues } from "../fields";
import { distance, hitShape, type Shape } from "../paint/shapes";
import type { Anchor, Point } from "../types";
import { drawingRegistry } from "./manager";
import type { Drawing, DrawingContext, DrawingDefinition, PaneView } from "./types";

interface Placed {
  definition: DrawingDefinition;
  context: DrawingContext;
}

/**
 * Null when the type is not registered or takes another number of points, as after a plugin was
 * removed or changed. Such a drawing is kept but cannot be shown.
 */
const place = (drawing: Drawing, view: PaneView): Placed | null => {
  const definition = drawingRegistry.get(drawing.type);
  if (definition?.points !== drawing.points.length) return null;
  const context: DrawingContext = {
    anchors: drawing.points,
    points: drawing.points.map((anchor) => ({ x: view.x(anchor.time), y: view.y(anchor.price) })),
    style: parseFieldValues(definition.style, drawing.style),
    view,
  };
  return { definition, context };
};

export const drawingShapes = (drawing: Drawing, view: PaneView): readonly Shape[] => {
  const placed = place(drawing, view);
  return placed ? placed.definition.shapes(placed.context) : [];
};

export const drawingHandles = (drawing: Drawing, view: PaneView): readonly Point[] => {
  const placed = place(drawing, view);
  if (!placed) return [];
  return placed.definition.handles?.(placed.context) ?? placed.context.points;
};

export const moveHandle = (
  drawing: Drawing,
  index: number,
  to: Anchor,
  view: PaneView,
): readonly Anchor[] => {
  const definition = drawingRegistry.get(drawing.type);
  return definition?.moveHandle
    ? definition.moveHandle(drawing.points, index, to, view)
    : drawing.points.map((anchor, i) => (i === index ? to : anchor));
};

type DrawingHit = { id: string; handle: number | null };

/** The frontmost drawing at `point`. Handles are only offered for `selected`. */
export const hitDrawings = (
  drawings: readonly Drawing[],
  selected: string | null,
  view: PaneView,
  point: Point,
  tolerance: number,
): DrawingHit | null => {
  const active = drawings.find((drawing) => drawing.id === selected);
  if (active) {
    const reach = tolerance + 4;
    const handle = drawingHandles(active, view).findIndex((at) => distance(at, point) <= reach);
    if (handle >= 0) return { id: active.id, handle };
  }
  const hit = drawings.findLast((drawing) =>
    drawingShapes(drawing, view).some((shape) => hitShape(shape, point, tolerance, view.theme)),
  );
  return hit ? { id: hit.id, handle: null } : null;
};
