import { textBox, type TextShape } from "../paint/shapes";
import { color, dash, defineDrawing, extendRight, fillOpacity, stroke, width } from "./define";
import { OVERSHOOT } from "./extend";

const LABEL_SIZE = 11;

/** Reads "0, 0.5, 1". Anything that is not a number is skipped. */
const parseLevels = (text: string): number[] => {
  const numbers = text
    .split(/[\s,;]+/)
    .filter((part) => part !== "")
    .map(Number)
    .filter(Number.isFinite);
  return [...new Set(numbers)].sort((a, b) => a - b);
};

/** Drops the labels that would be painted over the one before them. */
const withoutOverlaps = (labels: readonly TextShape[]): TextShape[] =>
  labels.reduce<TextShape[]>((kept, label) => {
    const last = kept.at(-1);
    return last && Math.abs(label.at.y - last.at.y) < LABEL_SIZE + 2 ? kept : [...kept, label];
  }, []);

export const fibRetracement = defineDrawing({
  type: "fibRetracement",
  name: "Fib retracement",
  icon: '<circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/><path d="M3 5h14M3 9.7h18M3 14.3h18M7 19h14"/>',
  points: 2,
  style: {
    color,
    width: { ...width, default: 1 },
    dash,
    levels: { kind: "text", label: "Levels", default: "0, 0.236, 0.382, 0.5, 0.618, 0.786, 1" },
    fillOpacity,
    extendRight,
    reverse: { kind: "boolean", label: "Reverse", default: false },
    labels: { kind: "boolean", label: "Labels", default: true },
  },
  shapes: ({ anchors, points: [a, b], style, view }) => {
    // Level 0 is where the move ended, level 1 where it started.
    const [one, zero] = style.reverse
      ? [anchors[1]!.price, anchors[0]!.price]
      : [anchors[0]!.price, anchors[1]!.price];
    const left = Math.min(a!.x, b!.x);
    const right = Math.max(a!.x, b!.x, style.extendRight ? view.width + OVERSHOOT : -Infinity);
    const levels = parseLevels(style.levels).map((level) => {
      const price = zero + (one - zero) * level;
      return { text: `${level} (${view.formatPrice(price)})`, y: view.y(price) };
    });

    const label = (at: Pick<TextShape, "at" | "align" | "baseline">, text: string): TextShape => ({
      kind: "text",
      text,
      color: style.color,
      size: LABEL_SIZE,
      ...at,
    });
    // Labels sit left of the lines, or on top of them when the pane ends there.
    const outside = levels.map(({ text, y }) =>
      label({ at: { x: left - 8, y }, align: "right", baseline: "middle" }, text),
    );
    const fits = outside.every((shape) => textBox(shape, view.theme).x >= 0);
    const labels = fits
      ? outside
      : levels.map(({ text, y }) =>
          label({ at: { x: Math.max(left, 0) + 4, y: y - 1 }, baseline: "bottom" }, text),
        );

    return [
      ...levels.slice(1).map(({ y }, i) => ({
        kind: "path" as const,
        points: [
          { x: left, y: levels[i]!.y },
          { x: right, y: levels[i]!.y },
          { x: right, y },
          { x: left, y },
        ],
        fill: style.color,
        fillOpacity: i % 2 === 0 ? style.fillOpacity : style.fillOpacity / 2,
        // The bands can cover the whole pane, where a drag has to pan the chart.
        inert: true,
      })),
      { kind: "path", points: [a!, b!], stroke: style.color, dash: "dashed" },
      ...levels.map(({ y }) => ({
        kind: "path" as const,
        points: [
          { x: left, y },
          { x: right, y },
        ],
        ...stroke(style),
      })),
      ...(style.labels ? withoutOverlaps(labels) : []),
    ];
  },
});
