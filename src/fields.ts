import { isColor } from "./view/theme";

export type FieldValue = number | string | boolean;

export interface NumberField {
  kind: "number";
  label: string;
  default: number;
  min?: number;
  max?: number;
  /** 1 means integers only. */
  step?: number;
}
export interface BooleanField {
  kind: "boolean";
  label: string;
  default: boolean;
}
export interface SelectField<V extends string = string> {
  kind: "select";
  label: string;
  default: V;
  options: readonly { value: V; label: string }[];
}
/** A CSS color, or a theme token such as `"up"`, or `"up/50"` for the token at 50% opacity. */
export interface ColorField {
  kind: "color";
  label: string;
  default: string;
}
export interface TextField {
  kind: "text";
  label: string;
  default: string;
}

/**
 * Describes one setting of an indicator, a drawing or a chart type: the TypeScript type of its value,
 * its default, its validation on import, and its row in the settings dialog.
 */
export type Field = NumberField | BooleanField | SelectField | ColorField | TextField;
export type Fields = Readonly<Record<string, Field>>;

/** Values typed by their fields. Where the fields are not known statically, any `FieldValue`. */
export type FieldValues<F extends Fields> = {
  -readonly [K in keyof F]: Field extends F[K]
    ? FieldValue
    : F[K] extends NumberField
      ? number
      : F[K] extends BooleanField
        ? boolean
        : F[K] extends SelectField<infer V>
          ? V
          : string;
};

export const fieldDefaults = <F extends Fields>(fields: F): FieldValues<F> =>
  Object.fromEntries(
    Object.entries(fields).map(([key, field]) => [key, field.default]),
  ) as FieldValues<F>;

/** Reads one untrusted value. Numbers are clamped to the field; anything else invalid is refused. */
export const parseFieldValue = (field: Field, raw: unknown): FieldValue | undefined => {
  switch (field.kind) {
    case "number": {
      if (typeof raw !== "number" || !Number.isFinite(raw)) return undefined;
      const value = field.step === 1 ? Math.round(raw) : raw;
      return Math.min(field.max ?? Infinity, Math.max(field.min ?? -Infinity, value));
    }
    case "boolean":
      return typeof raw === "boolean" ? raw : undefined;
    case "select":
      return field.options.some((option) => option.value === raw) ? (raw as string) : undefined;
    case "color":
      return typeof raw === "string" && isColor(raw) ? raw : undefined;
    case "text":
      return typeof raw === "string" ? raw : undefined;
  }
};

/** Defaults overlaid with the valid entries of `raw`. Unknown keys are dropped. */
export const parseFieldValues = <F extends Fields>(fields: F, raw: unknown): FieldValues<F> => {
  const input = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(fields).map(([key, field]) => [
      key,
      parseFieldValue(field, input[key]) ?? field.default,
    ]),
  ) as FieldValues<F>;
};
