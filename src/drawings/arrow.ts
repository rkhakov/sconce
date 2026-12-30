import type { TextShape } from "../paint/shapes";
import type { Point } from "../types";
import { color, dash, defineDrawing, stroke, width } from "./define";

const LABEL_GAP = 8;

/** Puts the label behind the tail, on the side the arrow points away from. */
const besideTail = (
  tail: Point,
  tip: Point,
): Required<Pick<TextShape, "at" | "align" | "baseline">> => {
  const run = tip.x - tail.x;
  const rise = tip.y - tail.y;
  if (Math.abs(run) > Math.abs(rise)) {
    return {
      at: { x: tail.x - Math.sign(run) * LABEL_GAP, y: tail.y },
      align: run > 0 ? "right" : "left",
      baseline: "middle",
    };
  }
  return {
    at: { x: tail.x, y: tail.y + (rise > 0 ? -LABEL_GAP : LABEL_GAP) },
    align: "center",
    baseline: rise > 0 ? "bottom" : "top",
  };
};

export const arrow = defineDrawing({
  type: "arrow",
  name: "Arrow",
  icon: '<path d="M5 19L19 5M10 5h9v9"/>',
  points: 2,
  style: {
    color,
    width,
    dash,
    text: { kind: "text", label: "Text", default: "" },
  },
  shapes: ({ points, style }) => [
    { kind: "path", points, ...stroke(style), arrow: true },
    ...(style.text.trim() === ""
      ? []
      : [
          {
            kind: "text" as const,
            text: style.text,
            color: style.color,
            size: 13,
            ...besideTail(points[0]!, points[1]!),
          },
        ]),
  ],
});
