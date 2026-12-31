import { defineDrawing, type Point, type Shape } from "svechka";

/** Andrews' pitchfork: a line from the first point through the middle of the other two. */
export const pitchfork = defineDrawing({
  type: "pitchfork",
  name: "Pitchfork",
  icon: '<path d="M3 12h18M8 5h13M8 19h13M8 5v14"/>',
  points: 3,
  style: {
    color: { kind: "color", label: "Color", default: "accent" },
    width: { kind: "number", label: "Width", default: 2, min: 1, max: 8, step: 1 },
    fillOpacity: {
      kind: "number",
      label: "Fill opacity",
      default: 0.1,
      min: 0,
      max: 1,
      step: 0.01,
    },
  },
  shapes({ points, style, view }) {
    const [a, b, c] = points as [Point, Point, Point];
    const middle = { x: (b.x + c.x) / 2, y: (b.y + c.y) / 2 };
    const run = middle.x - a.x;
    const slope = run === 0 ? 0 : (middle.y - a.y) / run;
    // Forward to the edge of the pane that the fork points at.
    const edge = run < 0 ? 0 : view.width;
    const tine = (from: Point): Point[] => [from, { x: edge, y: from.y + slope * (edge - from.x) }];
    const line = (points: Point[]): Shape => ({
      kind: "path",
      points,
      stroke: style.color,
      width: style.width,
    });
    return [
      {
        kind: "path",
        points: [...tine(b), ...tine(c).reverse()],
        fill: style.color,
        fillOpacity: style.fillOpacity,
      },
      line(tine(a)),
      line(tine(b)),
      line(tine(c)),
      line([b, c]),
    ];
  },
});
