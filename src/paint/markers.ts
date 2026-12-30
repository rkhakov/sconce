import type { PaneView } from "../drawings/types";
import type { Point } from "../types";
import { hitShape, type Shape } from "./shapes";

/** A sign attached to a bar: a fill, an earnings date, a note. */
export interface Marker {
  /** Returned by the `markerClick` event and accepted by `scrollToMarker`. */
  id: string;
  /** Any time inside the bar. */
  time: number;
  /** `price` places it at `price`; the others keep clear of the bar and of each other. */
  position: "above" | "below" | "price";
  price?: number;
  shape: "arrowUp" | "arrowDown" | "circle" | "square";
  /** CSS color or theme token. */
  color: string;
  text?: string;
}

const SIZE = 10;
const GAP = 6;
const TEXT = 11;

const symbol = (marker: Marker, { x, y }: Point): Shape => {
  const half = SIZE / 2;
  const path = (points: Point[]): Shape => ({
    kind: "path",
    points,
    closed: true,
    fill: marker.color,
    fillOpacity: 1,
  });
  switch (marker.shape) {
    case "circle":
      return { kind: "circle", center: { x, y }, radius: half, fill: marker.color, fillOpacity: 1 };
    case "square":
      return path([
        { x: x - half, y: y - half },
        { x: x + half, y: y - half },
        { x: x + half, y: y + half },
        { x: x - half, y: y + half },
      ]);
    case "arrowUp":
    case "arrowDown": {
      const up = marker.shape === "arrowUp" ? 1 : -1;
      const stem = SIZE / 6;
      return path(
        [
          [0, -half],
          [half, half * 0.1],
          [stem, half * 0.1],
          [stem, half],
          [-stem, half],
          [-stem, half * 0.1],
          [-half, half * 0.1],
        ].map(([dx, dy]) => ({ x: x + dx!, y: y + dy! * up })),
      );
    }
  }
};

interface PlacedMarker {
  marker: Marker;
  shapes: readonly Shape[];
}

/** Shapes of the markers in view. Markers that share a bar and a side are stacked outward. */
export const placeMarkers = (markers: readonly Marker[], view: PaneView): PlacedMarker[] => {
  const used = new Map<string, number>();
  const placed: PlacedMarker[] = [];
  for (const marker of markers) {
    const bar = view.bars[view.indexOf(marker.time)];
    if (!bar) continue;
    const x = view.x(marker.time);
    if (x < -100 || x > view.width + 100) continue;
    const label = (at: Point, align: "left" | "center", baseline: "middle" | "top" | "bottom") =>
      ({
        kind: "text",
        text: marker.text ?? "",
        at,
        color: "text",
        size: TEXT,
        align,
        baseline,
      }) as const;
    if (marker.position === "price") {
      const y = view.y(marker.price ?? bar.close);
      placed.push({
        marker,
        shapes: [
          symbol(marker, { x, y }),
          ...(marker.text ? [label({ x: x + SIZE, y }, "left", "middle")] : []),
        ],
      });
      continue;
    }
    const side = marker.position === "above" ? -1 : 1;
    const key = `${bar.time}${marker.position}`;
    const offset = used.get(key) ?? GAP;
    const edge = view.y(side < 0 ? bar.high : bar.low);
    const center = edge + side * (offset + SIZE / 2);
    const textAt = center + side * (SIZE / 2 + 3);
    placed.push({
      marker,
      shapes: [
        symbol(marker, { x, y: center }),
        ...(marker.text ? [label({ x, y: textAt }, "center", side < 0 ? "bottom" : "top")] : []),
      ],
    });
    used.set(key, offset + SIZE + (marker.text ? TEXT + 5 : 3));
  }
  return placed;
};

export const hitMarkers = (
  markers: readonly Marker[],
  view: PaneView,
  point: Point,
  tolerance: number,
): string | null =>
  placeMarkers(markers, view).findLast(({ shapes }) =>
    shapes.some((shape) => hitShape(shape, point, tolerance, view.theme)),
  )?.marker.id ?? null;
