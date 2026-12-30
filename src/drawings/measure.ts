import { isIntraday } from "../data/timeframe";
import { textBox, type TextShape } from "../paint/shapes";
import type { Anchor } from "../types";
import { defineDrawing, fillOpacity } from "./define";
import type { PaneView } from "./types";

const SECOND = 1000;
const DAY = 86_400 * SECOND;
const UNITS = [
  ["day", DAY],
  ["hour", 3600 * SECOND],
  ["minute", 60 * SECOND],
  ["second", SECOND],
] as const;

/** The two largest units, for example "2h", "1d 4h" or, in Russian, "45 мин". */
const formatElapsed = (milliseconds: number, locale: string): string => {
  const first = UNITS.findIndex(([, size]) => milliseconds >= size);
  if (first === -1) return "";
  return UNITS.slice(first, first + 2)
    .map(([unit, size], i) => {
      const rest = i === 0 ? milliseconds : milliseconds % UNITS[first]![1];
      return { unit, count: Math.floor(rest / size) };
    })
    .filter(({ count }) => count > 0)
    .map(({ unit, count }) =>
      count.toLocaleString(locale, { style: "unit", unit, unitDisplay: "narrow" }),
    )
    .join(" ");
};

const describe = (a: Anchor, b: Anchor, view: PaneView): string => {
  const change = b.price - a.price;
  const share = (change / Math.abs(a.price)).toLocaleString(view.locale, {
    style: "percent",
    minimumFractionDigits: 2,
  });
  const percent = a.price === 0 ? "" : ` (${share})`;
  const bars = Math.abs(view.indexOf(b.time) - view.indexOf(a.time));
  const between = Math.abs(b.time - a.time);
  // Daily bars across a clock change are 23 or 25 hours apart.
  const elapsed = formatElapsed(
    isIntraday(view.timeframe) ? between : Math.round(between / DAY) * DAY,
    view.locale,
  );
  return (
    `${change > 0 ? "+" : ""}${view.formatPrice(change)}${percent}` +
    ` · ${bars} × ${view.timeframe}${elapsed && ` · ${elapsed}`}`
  );
};

/** Height of the label and its gap to the box. */
const LABEL_SPACE = 34;

const keepInside = (shape: TextShape, view: PaneView): TextShape => {
  const box = textBox(shape, view.theme);
  const shift = (start: number, size: number, limit: number) =>
    Math.max(0, Math.min(start, limit - size)) - start;
  return {
    ...shape,
    at: {
      x: shape.at.x + shift(box.x, box.width, view.width),
      y: shape.at.y + shift(box.y, box.height, view.height),
    },
  };
};

export const measure = defineDrawing({
  type: "measure",
  name: "Measure",
  icon: '<path d="M3 8h18v8H3zM7.5 8v3M12 8v4M16.5 8v3"/>',
  points: 2,
  style: {
    upColor: { kind: "color", label: "Up color", default: "up" },
    downColor: { kind: "color", label: "Down color", default: "down" },
    fillOpacity,
  },
  shapes: ({ anchors, points: [a, b], style, view }) => {
    const rises = anchors[1]!.price >= anchors[0]!.price;
    const color = rises ? style.upColor : style.downColor;
    const left = Math.min(a!.x, b!.x);
    const right = Math.max(a!.x, b!.x);
    const top = Math.min(a!.y, b!.y);
    const bottom = Math.max(a!.y, b!.y);
    const center = { x: (left + right) / 2, y: (top + bottom) / 2 };
    const fitsAbove = top >= LABEL_SPACE;
    const fitsBelow = bottom <= view.height - LABEL_SPACE;
    // At the end of the move, unless only the other side has room.
    const above = rises ? fitsAbove || !fitsBelow : fitsAbove && !fitsBelow;
    const label: TextShape = {
      kind: "text",
      text: describe(anchors[0]!, anchors[1]!, view),
      at: { x: center.x, y: above ? top - 6 : bottom + 6 },
      align: "center",
      baseline: above ? "bottom" : "top",
      color: "labelText",
      background: color,
      padding: 6,
    };
    const inView = right > 0 && left < view.width && bottom > 0 && top < view.height;
    return [
      {
        kind: "path",
        points: [
          { x: left, y: top },
          { x: right, y: top },
          { x: right, y: bottom },
          { x: left, y: bottom },
        ],
        fill: color,
        fillOpacity: style.fillOpacity,
      },
      {
        kind: "path",
        points: [
          { x: a!.x, y: center.y },
          { x: b!.x, y: center.y },
        ],
        stroke: color,
        arrow: true,
      },
      {
        kind: "path",
        points: [
          { x: center.x, y: a!.y },
          { x: center.x, y: b!.y },
        ],
        stroke: color,
        arrow: true,
      },
      inView ? keepInside(label, view) : label,
    ];
  },
});
