import { dash } from "../drawings/define";
import {
  parseFieldValue,
  type Field,
  type Fields,
  type FieldValue,
  type NumberField,
} from "../fields";
import type { Dash } from "../paint/shapes";
import { colorButton } from "./colors";
import { el } from "./dom";
import type { Translate } from "./messages";

export const dashOptions = (t: Translate): readonly { value: Dash; label: string }[] =>
  dash.options.map(({ value, label }) => ({ value, label: t(label) }));

export const selectInput = <V extends string>(
  options: readonly { value: V; label: string }[],
  value: V,
  set: (value: V) => void,
): HTMLSelectElement => {
  const select = el(
    "select",
    { class: "svechka-input", change: () => set(select.value as V) },
    ...options.map((option) => el("option", { value: option.value }, option.label)),
  );
  select.value = value;
  return select;
};

export const checkbox = (checked: boolean, set: (checked: boolean) => void): HTMLInputElement => {
  const input = el("input", {
    class: "svechka-checkbox",
    type: "checkbox",
    checked,
    change: () => set(input.checked),
  });
  return input;
};

export const numberInput = (
  field: Pick<NumberField, "min" | "max" | "step">,
  value: number,
  set: (value: number) => void,
): HTMLInputElement => {
  let last = value;
  const input = el("input", {
    class: "svechka-input svechka-number",
    type: "number",
    inputmode: "decimal",
    min: field.min,
    max: field.max,
    step: field.step ?? "any",
    value,
    input: () => {
      const typed = { ...field, kind: "number", label: "", default: 0 } as const;
      const next = parseFieldValue(typed, input.valueAsNumber);
      if (next !== undefined) set((last = next as number));
    },
    // Shows what became of a value that was empty or out of range.
    change: () => (input.value = String(last)),
  });
  return input;
};

/** A share from 0 to 1, such as the opacity of a fill. */
const shareInput = (field: NumberField, value: number, set: (value: number) => void) => {
  const output = el("output");
  const show = () => (output.textContent = `${Math.round(input.valueAsNumber * 100)}%`);
  const input = el("input", {
    class: "svechka-range",
    type: "range",
    min: field.min,
    max: field.max,
    step: field.step ?? "any",
    value,
    input: () => {
      set(input.valueAsNumber);
      show();
    },
  });
  show();
  return [input, output];
};

const controls = (
  t: Translate,
  field: Field,
  value: FieldValue,
  set: (value: FieldValue) => void,
): HTMLElement[] => {
  switch (field.kind) {
    case "number":
      return field.min === 0 && field.max === 1
        ? shareInput(field, value as number, set)
        : [numberInput(field, value as number, set)];
    case "boolean":
      return [checkbox(value as boolean, set)];
    case "select": {
      const options = field.options.map((option) => ({ ...option, label: t(option.label) }));
      return [selectInput(options, value as string, set)];
    }
    case "color":
      return [colorButton(t, t(field.label), value as string, set).element];
    case "text": {
      // Texts on the chart have several lines.
      const lines = (value as string).split("\n").length;
      const input = el("textarea", {
        class: "svechka-input svechka-textarea",
        rows: lines,
        input: () => set(input.value),
      });
      input.value = value as string;
      return [input];
    }
  }
};

/** One labelled row per field. `set` runs while the user types or drags. */
export const fieldRows = (
  t: Translate,
  fields: Fields,
  values: Readonly<Record<string, FieldValue>>,
  set: (key: string, value: FieldValue) => void,
): HTMLElement[] =>
  Object.entries(fields).map(([key, field]) =>
    // A label would pass clicks inside the open palette on to the button that opened it.
    el(
      field.kind === "color" ? "div" : "label",
      { class: "svechka-row" },
      el("span", { class: "svechka-row-label" }, t(field.label)),
      ...controls(t, field, values[key] ?? field.default, (value) => set(key, value)),
    ),
  );
