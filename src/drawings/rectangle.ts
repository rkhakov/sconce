import { color, dash, defineDrawing, extendRight, fillOpacity, stroke, width } from "./define";
import { OVERSHOOT } from "./extend";

/**
 * Which anchor each handle takes its time and its price from. Handles are tied to anchors rather
 * than to "top left", so a drag keeps its handle when the corners cross.
 */
const HANDLES: readonly { time?: 0 | 1; price?: 0 | 1 }[] = [
  { time: 0, price: 0 },
  { time: 1, price: 0 },
  { time: 1, price: 1 },
  { time: 0, price: 1 },
  { price: 0 },
  { time: 1 },
  { price: 1 },
  { time: 0 },
];

export const rectangle = defineDrawing({
  type: "rectangle",
  name: "Rectangle",
  icon: '<circle cx="5" cy="6" r="2"/><circle cx="19" cy="18" r="2"/><path d="M7 6h12v10M17 18H5V8"/>',
  points: 2,
  style: { color, width: { ...width, default: 1 }, dash, fillOpacity, extendRight },
  shapes: ({ points: [a, b], style, view }) => {
    const left = Math.min(a!.x, b!.x);
    const right = Math.max(a!.x, b!.x, style.extendRight ? view.width + OVERSHOOT : -Infinity);
    return [
      {
        kind: "path",
        points: [
          { x: left, y: a!.y },
          { x: right, y: a!.y },
          { x: right, y: b!.y },
          { x: left, y: b!.y },
        ],
        closed: true,
        ...stroke(style),
        fill: style.color,
        fillOpacity: style.fillOpacity,
      },
    ];
  },
  handles: ({ points }) => {
    const middle = { x: (points[0]!.x + points[1]!.x) / 2, y: (points[0]!.y + points[1]!.y) / 2 };
    return HANDLES.map(({ time, price }) => ({
      x: time === undefined ? middle.x : points[time]!.x,
      y: price === undefined ? middle.y : points[price]!.y,
    }));
  },
  moveHandle: (anchors, index, to) =>
    anchors.map((anchor, i) => ({
      time: HANDLES[index]!.time === i ? to.time : anchor.time,
      price: HANDLES[index]!.price === i ? to.price : anchor.price,
    })),
});
