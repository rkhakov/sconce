import type { BooleanField, ColorField, Fields, NumberField, SelectField } from "../fields";
import type { Dash } from "../paint/shapes";
import type { DrawingDefinition } from "./types";

/** Describes a drawing tool, with the types of its style values taken from `style`. */
export const defineDrawing = <const F extends Fields>(definition: DrawingDefinition<F>) =>
  definition;

export const color = {
  kind: "color",
  label: "Color",
  default: "accent",
} as const satisfies ColorField;

export const width = {
  kind: "number",
  label: "Width",
  default: 2,
  min: 1,
  max: 8,
  step: 1,
} as const satisfies NumberField;

export const dash = {
  kind: "select",
  label: "Line style",
  default: "solid",
  options: [
    { value: "solid", label: "Solid" },
    { value: "dashed", label: "Dashed" },
    { value: "dotted", label: "Dotted" },
  ],
} as const satisfies SelectField<Dash>;

export const fillOpacity = {
  kind: "number",
  label: "Fill opacity",
  default: 0.12,
  min: 0,
  max: 1,
  step: 0.01,
} as const satisfies NumberField;

export const extendRight = {
  kind: "boolean",
  label: "Extend right",
  default: false,
} as const satisfies BooleanField;

/** The stroke of a path, from a tool's `color`, `width` and `dash`. */
export const stroke = (style: { color: string; width: number; dash: Dash }) => ({
  stroke: style.color,
  width: style.width,
  dash: style.dash,
});
