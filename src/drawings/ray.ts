import { color, dash, defineDrawing, stroke, width } from "./define";
import { extend } from "./extend";

export const ray = defineDrawing({
  type: "ray",
  name: "Ray",
  icon: '<circle cx="5" cy="19" r="2"/><circle cx="13" cy="11" r="2"/><path d="M6.5 17.5l5-5M14.5 9.5L21 3"/>',
  points: 2,
  style: { color, width, dash },
  shapes: ({ points, style, view }) => [
    { kind: "path", points: [points[0]!, extend(points[0]!, points[1]!, view)], ...stroke(style) },
  ],
});
