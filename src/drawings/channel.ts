import type { Anchor, Point } from "../types";
import { color, dash, defineDrawing, fillOpacity, stroke, width } from "./define";

/** Height at `x` of the line through `a` and `b`. */
const lineAt = (a: Point, b: Point, x: number): number =>
  a.x === b.x ? a.y : a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);

/** The base line, the line parallel to it through the third point, and the line between them. */
const channelLines = ([a, b, c]: readonly Point[]) => {
  const offset = c!.y - lineAt(a!, b!, c!.x);
  const shifted = (by: number) => [a!, b!].map(({ x, y }) => ({ x, y: y + by }));
  return { base: [a!, b!], middle: shifted(offset / 2), parallel: shifted(offset) };
};

export const channel = defineDrawing({
  type: "channel",
  name: "Parallel channel",
  icon: '<circle cx="5" cy="20" r="2"/><circle cx="19" cy="12" r="2"/><circle cx="12" cy="8" r="2"/><path d="M6.7 19l10.6-6M3 13.1l7.3-4.1M13.7 7L21 2.9"/>',
  points: 3,
  style: {
    color,
    width,
    dash,
    fillOpacity,
    middle: { kind: "boolean", label: "Middle line", default: true },
  },
  shapes: ({ points, style }) => {
    const { base, middle, parallel } = channelLines(points);
    const outline = [...base, ...parallel.toReversed()];
    return [
      { kind: "path", points: outline, fill: style.color, fillOpacity: style.fillOpacity },
      { kind: "path", points: base, ...stroke(style) },
      { kind: "path", points: parallel, ...stroke(style) },
      ...(style.middle
        ? [{ kind: "path", points: middle, stroke: style.color, dash: "dashed" } as const]
        : []),
    ];
  },
  /** Base ends, parallel ends, then the middle of the parallel line. */
  handles: ({ points }) => {
    const { base, parallel } = channelLines(points);
    const [a, b] = parallel;
    return [...base, ...parallel, { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 }];
  },
  moveHandle: ([a, b, c], index, to, view) => {
    switch (index) {
      case 0:
      case 1: {
        const [start, end] = index === 0 ? [to, b!] : [a!, to];
        const pixel = ({ time, price }: Anchor) => ({ x: view.x(time), y: view.y(price) });
        const third = pixel(c!);
        const offset = third.y - lineAt(pixel(a!), pixel(b!), third.x);
        const [from, until] = [pixel(start), pixel(end)];
        // The third point follows, so the channel keeps its height. It has to be over the base line:
        // farther out a steep one leads to prices without end.
        const isOver = (third.x - from.x) * (third.x - until.x) <= 0;
        const time = isOver ? c!.time : to.time;
        const price = view.priceAt(lineAt(from, until, view.x(time)) + offset);
        return [start, end, { time, price: Number(price.toPrecision(12)) }];
      }
      case 2:
        return [{ time: to.time, price: a!.price }, b!, to];
      case 3:
        return [a!, { time: to.time, price: b!.price }, to];
      default:
        return [a!, b!, to];
    }
  },
});
