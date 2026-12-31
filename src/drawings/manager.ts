import { fieldDefaults, type FieldValue, type Fields } from "../fields";
import { createId } from "../id";
import { createRegistry } from "../registry";
import type { ChartDocument } from "../state/document";
import type { MagnetMode } from "../types";
import { builtinDrawings } from "./builtin";
import type { Drawing, DrawingDefinition } from "./types";

export const drawingRegistry = createRegistry<DrawingDefinition>(builtinDrawings);

/** Makes a drawing tool available to every chart on the page, by its `type`. */
export const registerDrawing = <F extends Fields>(definition: DrawingDefinition<F>): void =>
  drawingRegistry.register(definition);

export interface DrawingInit extends Partial<Omit<Drawing, "type" | "points">> {
  type: string;
  points: Drawing["points"];
}

/** JSON has no NaN, so a saved state with one could not be read again. */
const checkPoints = (type: string, points: Drawing["points"]): void => {
  if (!points.every(({ time, price }) => Number.isFinite(time) && Number.isFinite(price)))
    throw new Error(`"${type}" needs points with a finite time and price`);
};

export const createDrawing = (init: DrawingInit): Drawing => {
  const definition = drawingRegistry.get(init.type);
  if (!definition) throw new Error(`Unknown drawing type "${init.type}"`);
  if (init.points.length !== definition.points)
    throw new Error(`"${init.type}" needs ${definition.points} points, got ${init.points.length}`);
  checkPoints(init.type, init.points);
  return {
    id: init.id ?? createId(),
    type: init.type,
    pane: init.pane ?? "main",
    points: init.points,
    style: { ...(fieldDefaults(definition.style) as Record<string, FieldValue>), ...init.style },
    locked: init.locked ?? false,
    hidden: init.hidden ?? false,
  };
};

export interface DrawingSelection {
  selected: string | null;
  tool: string | null;
}

/** The drawings of one chart and the tool in hand: `chart.drawings`. */
export class DrawingManager {
  readonly #document: ChartDocument;
  readonly #changed: () => void;
  #selected: string | null = null;
  #tool: string | null = null;
  /** Snaps anchors to the open, high, low or close under the pointer. */
  magnet: MagnetMode = "off";
  /** Keep the tool in hand after placing a drawing. */
  keepTool = false;

  constructor(document: ChartDocument, changed: () => void) {
    this.#document = document;
    this.#changed = changed;
  }

  /** From back to front. */
  get list(): readonly Drawing[] {
    return this.#document.drawings;
  }

  get(id: string): Drawing | undefined {
    return this.list.find((drawing) => drawing.id === id);
  }

  /** Returns the id of the new drawing. Throws for an unknown type or points that do not fit it. */
  add(init: DrawingInit): string {
    const drawing = createDrawing(init);
    this.#document.drawings = [...this.list, drawing];
    return drawing.id;
  }

  /** `style` is merged with the current one. Throws for points that are not finite. */
  update(id: string, patch: Partial<Omit<Drawing, "id" | "type">>): void {
    this.#document.drawings = this.list.map((drawing) => {
      if (drawing.id !== id) return drawing;
      if (patch.points) checkPoints(drawing.type, patch.points);
      return { ...drawing, ...patch, style: { ...drawing.style, ...patch.style } };
    });
  }

  /** Lock, unlock, hide or show every drawing in one undo step. */
  updateAll(patch: Partial<Pick<Drawing, "locked" | "hidden">>): void {
    this.#document.drawings = this.list.map((drawing) => ({ ...drawing, ...patch }));
  }

  remove(id: string): void {
    this.#document.drawings = this.list.filter((drawing) => drawing.id !== id);
  }

  removeAll(): void {
    this.#document.drawings = [];
  }

  /** Moves a drawing in front of or behind all the others. */
  reorder(id: string, to: "front" | "back"): void {
    const moved = this.get(id);
    if (!moved) return;
    const rest = this.list.filter((drawing) => drawing !== moved);
    this.#document.drawings = to === "front" ? [...rest, moved] : [moved, ...rest];
  }

  /** Id of the selected drawing, or null. */
  get selected(): string | null {
    return this.#selected;
  }

  select(id: string | null): void {
    if (id === this.#selected) return;
    this.#selected = id;
    this.#changed();
  }

  /** Type of the tool in hand, or null for the pointer. */
  get tool(): string | null {
    return this.#tool;
  }

  setTool(type: string | null): void {
    if (type !== null && !drawingRegistry.get(type))
      throw new Error(`Unknown drawing type "${type}"`);
    if (type === this.#tool) return;
    this.#tool = type;
    if (type) this.#selected = null;
    this.#changed();
  }
}
