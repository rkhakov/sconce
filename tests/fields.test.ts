import { describe, expect, it } from "vitest";
import { fieldDefaults, parseFieldValues, type Fields } from "../src/fields";

const fields = {
  length: { kind: "number", label: "Length", default: 20, min: 1, max: 500, step: 1 },
  factor: { kind: "number", label: "Factor", default: 1.5 },
  shown: { kind: "boolean", label: "Shown", default: true },
  source: {
    kind: "select",
    label: "Source",
    default: "close",
    options: [
      { value: "close", label: "Close" },
      { value: "open", label: "Open" },
    ],
  },
  note: { kind: "text", label: "Note", default: "" },
} as const satisfies Fields;

describe("settings from outside", () => {
  it("fill in defaults for what is missing and drop what is unknown", () => {
    expect(parseFieldValues(fields, { factor: 2, other: 1 })).toEqual({
      ...fieldDefaults(fields),
      factor: 2,
    });
    expect(parseFieldValues(fields, undefined)).toEqual(fieldDefaults(fields));
    expect(parseFieldValues(fields, null)).toEqual(fieldDefaults(fields));
  });

  it("keep numbers within their limits and whole where only whole ones make sense", () => {
    const length = (value: unknown) => parseFieldValues(fields, { length: value }).length;
    expect(length(0)).toBe(1);
    expect(length(9999)).toBe(500);
    expect(length(14.6)).toBe(15);
  });

  it("refuse values of another kind", () => {
    expect(
      parseFieldValues(fields, {
        length: "14",
        factor: NaN,
        shown: 1,
        source: "volume",
        note: 5,
      }),
    ).toEqual(fieldDefaults(fields));
  });
});
