import { color, dash, defineDrawing, stroke, width } from "./define";

export const verticalLine = defineDrawing({
  type: "verticalLine",
  name: "Vertical line",
  icon: '<circle cx="12" cy="12" r="2"/><path d="M12 3v7M12 14v7"/>',
  points: 1,
  style: { color, width, dash },
  shapes: ({ points, style, view }) => {
    const { x } = points[0]!;
    return [
      {
        kind: "path",
        points: [
          { x, y: 0 },
          { x, y: view.height },
        ],
        ...stroke(style),
      },
    ];
  },
  // The anchor may be scrolled away while the line itself runs through the whole pane.
  handles: ({ points, view }) => [
    { x: points[0]!.x, y: Math.min(view.height - 8, Math.max(8, points[0]!.y)) },
  ],
});
