import { color, dash, defineDrawing, stroke, width } from "./define";

export const horizontalLine = defineDrawing({
  type: "horizontalLine",
  name: "Horizontal line",
  icon: '<circle cx="12" cy="12" r="2"/><path d="M3 12h7M14 12h7"/>',
  points: 1,
  style: { color, width, dash },
  shapes: ({ anchors, points, style, view }) => {
    const { y } = points[0]!;
    const above = y > 24;
    return [
      {
        kind: "path",
        points: [
          { x: 0, y },
          { x: view.width, y },
        ],
        ...stroke(style),
      },
      {
        kind: "text",
        text: view.formatPrice(anchors[0]!.price),
        at: { x: view.width - 6, y: above ? y - 3 : y + 3 },
        align: "right",
        baseline: above ? "bottom" : "top",
        color: style.color,
        size: 11,
      },
    ];
  },
  // The anchor may be scrolled away while the line itself is always in view.
  handles: ({ points, view }) => [
    { x: Math.min(view.width - 8, Math.max(8, points[0]!.x)), y: points[0]!.y },
  ],
});
