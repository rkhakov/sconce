import type { Anchor, Point } from "../types";
import { color, dash, defineDrawing, fillOpacity, stroke, width } from "./define";

/** The base line, the line parallel to it through the third point, and the line between them. */
const channelLines = ([a, b, c]: readonly Point[]) => {
  const run = b!.x - a!.x;
  const t = run === 0 ? 0 : (c!.x - a!.x) / run;
  const offset = c!.y - (a!.y + (b!.y - a!.y) * t);
  const shifted = (by: number) => [a!, b!].map(({ x, y }) => ({ x, y: y + by }));
  return { base: [a!, b!], middle: shifted(offset / 2), parallel: shifted(offset) };
};

const priceOnLine = (a: Anchor, b: Anchor, time: number): number =>
  a.time === b.time
    ? a.price
    : a.price + ((b.price - a.price) * (time - a.time)) / (b.time - a.time);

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
  moveHandle: ([a, b, c], index, to) => {
    switch (index) {
      case 0:
      case 1: {
        const [start, end] = index === 0 ? [to, b!] : [a!, to];
        // The third point follows, so the channel keeps its height.
        const time = c!.time === (index === 0 ? a! : b!).time ? to.time : c!.time;
        const shift = priceOnLine(start, end, time) - priceOnLine(a!, b!, c!.time);
        return [start, end, { time, price: c!.price + shift }];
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
