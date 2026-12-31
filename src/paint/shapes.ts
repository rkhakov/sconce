/**
 * Shapes are the drawing vocabulary for drawing tools, markers and host overlays. A tool returns
 * shapes; the same list is painted and hit-tested, so what is visible is what can be clicked.
 */
import type { Point } from "../types";
import { resolveColor, type Theme } from "../view/theme";

export type Dash = "solid" | "dashed" | "dotted";

export interface PathShape {
  kind: "path";
  points: readonly Point[];
  /** Join the last point to the first. */
  closed?: boolean;
  stroke?: string;
  width?: number;
  dash?: Dash;
  fill?: string;
  /** 0 to 1, applied to the fill only. */
  fillOpacity?: number;
  /** Arrow head on the last point. */
  arrow?: boolean;
  /** Leave this shape out of hit-testing. */
  inert?: boolean;
}

export interface CircleShape {
  kind: "circle";
  center: Point;
  radius: number;
  stroke?: string;
  width?: number;
  fill?: string;
  fillOpacity?: number;
  inert?: boolean;
}

export interface TextShape {
  kind: "text";
  /** Lines are split on `\n`. */
  text: string;
  at: Point;
  color: string;
  size?: number;
  bold?: boolean;
  align?: "left" | "center" | "right";
  /** Where `at.y` sits on the text block. */
  baseline?: "top" | "middle" | "bottom";
  /** Rounded box behind the text. */
  background?: string;
  padding?: number;
  inert?: boolean;
}

export type Shape = PathShape | CircleShape | TextShape;

export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Farther from the origin than any screen reaches. Canvas gets slow and imprecise beyond this. */
const REACH = 10_000;

/**
 * Cuts a path to the box of ±REACH. Where the path leaves the box it follows the box edge, which is
 * never on screen, so the same points serve the stroke and the fill.
 */
const clipToReach = (points: readonly Point[], closed: boolean): readonly Point[] => {
  let path = points;
  for (const axis of ["x", "y"] as const) {
    for (const side of [-1, 1]) {
      const inside = (point: Point) => point[axis] * side <= REACH;
      path = path.flatMap((point, i) => {
        const previous = i > 0 || closed ? path.at(i - 1)! : point;
        if (inside(previous) === inside(point)) return inside(point) ? [point] : [];
        const t = (side * REACH - previous[axis]) / (point[axis] - previous[axis]);
        const cut = {
          x: previous.x + (point.x - previous.x) * t,
          y: previous.y + (point.y - previous.y) * t,
        };
        return inside(point) ? [cut, point] : [cut];
      });
    }
  }
  return path;
};

/** Puts horizontal and vertical edges on the pixel grid, so a 1px line covers one row of pixels. */
const alignToPixels = ({ points, closed, stroke, width = 1 }: PathShape): readonly Point[] => {
  const offset = stroke ? (Math.round(width) % 2) / 2 : 0;
  const snap = (value: number) => Math.round(value - offset) + offset;
  return points.map((point, i) => {
    const neighbors = [
      i > 0 || closed ? points.at(i - 1)! : undefined,
      points[i + 1] ?? (closed ? points[0] : undefined),
    ];
    const shared = (axis: "x" | "y") =>
      neighbors.some((other) => other && Math.abs(other[axis] - point[axis]) < 0.01);
    return {
      x: shared("x") ? snap(point.x) : point.x,
      y: shared("y") ? snap(point.y) : point.y,
    };
  });
};

export const dashPattern = (dash: Dash, width: number): number[] => {
  const unit = Math.max(1, width);
  switch (dash) {
    case "solid":
      return [];
    case "dashed":
      return [5 * unit, 4 * unit];
    case "dotted":
      return [unit, 2 * unit];
  }
};

/** The triangle with its tip on `tip`, and where the line has to stop so it stays behind it. */
const arrowHead = (from: Point, tip: Point, width: number) => {
  const reach = distance(from, tip);
  if (reach === 0) return undefined;
  const scale = Math.min(1, (5 + 3 * width) / reach);
  const back = { x: (from.x - tip.x) * scale, y: (from.y - tip.y) * scale };
  const base = { x: tip.x + back.x, y: tip.y + back.y };
  return {
    lineEnd: { x: tip.x + back.x * 0.8, y: tip.y + back.y * 0.8 },
    triangle: [
      tip,
      { x: base.x - back.y * 0.45, y: base.y + back.x * 0.45 },
      { x: base.x + back.y * 0.45, y: base.y - back.x * 0.45 },
    ],
  };
};

const trace = (
  canvas: CanvasRenderingContext2D,
  points: readonly Point[],
  closed: boolean,
): void => {
  canvas.beginPath();
  for (const point of points) canvas.lineTo(point.x, point.y);
  if (closed) canvas.closePath();
};

const paintPath = (canvas: CanvasRenderingContext2D, shape: PathShape, theme: Theme): void => {
  const { closed = false, width = 1, dash = "solid" } = shape;
  const points = alignToPixels(shape);
  // A price at or below zero has no place on a log scale.
  if (!points.every((point) => Number.isFinite(point.x + point.y))) return;

  if (shape.fill) {
    canvas.fillStyle = resolveColor(theme, shape.fill);
    canvas.save();
    canvas.globalAlpha *= shape.fillOpacity ?? 1;
    trace(canvas, clipToReach(points, true), true);
    canvas.fill();
    canvas.restore();
  }
  if (!shape.stroke) return;

  const head = shape.arrow ? arrowHead(points.at(-2)!, points.at(-1)!, width) : undefined;
  const line = clipToReach(head ? [...points.slice(0, -1), head.lineEnd] : points, closed);
  canvas.strokeStyle = canvas.fillStyle = resolveColor(theme, shape.stroke);
  canvas.lineWidth = width;
  canvas.lineJoin = closed ? "miter" : "round";
  canvas.setLineDash(dashPattern(dash, width));
  // Dashes are counted from the true start, or they would crawl along a clipped line while panning.
  if (line[0]) canvas.lineDashOffset = distance(line[0], points[0]!);
  trace(canvas, line, closed);
  canvas.stroke();
  if (head) {
    trace(canvas, clipToReach(head.triangle, true), true);
    canvas.fill();
  }
};

const paintCircle = (canvas: CanvasRenderingContext2D, shape: CircleShape, theme: Theme): void => {
  canvas.beginPath();
  canvas.arc(shape.center.x, shape.center.y, shape.radius, 0, 2 * Math.PI);
  if (shape.fill) {
    canvas.fillStyle = resolveColor(theme, shape.fill);
    canvas.save();
    canvas.globalAlpha *= shape.fillOpacity ?? 1;
    canvas.fill();
    canvas.restore();
  }
  if (shape.stroke) {
    canvas.strokeStyle = resolveColor(theme, shape.stroke);
    canvas.lineWidth = shape.width ?? 1;
    canvas.stroke();
  }
};

const DEFAULT_TEXT_SIZE = 12;

const fontOf = (shape: TextShape, theme: Theme): string =>
  `${shape.bold ? "600 " : ""}${shape.size ?? DEFAULT_TEXT_SIZE}px ${theme.font}`;

const paddingOf = (shape: TextShape): number => shape.padding ?? (shape.background ? 4 : 0);

const lineHeightOf = (shape: TextShape): number =>
  Math.round((shape.size ?? DEFAULT_TEXT_SIZE) * 1.3);

let measuring: OffscreenCanvasRenderingContext2D | null | undefined;

const textWidth = (line: string, font: string, size: number): number => {
  if (measuring === undefined) {
    measuring =
      typeof OffscreenCanvas === "undefined" ? null : new OffscreenCanvas(1, 1).getContext("2d");
  }
  if (!measuring) return line.length * size * 0.6;
  measuring.font = font;
  return measuring.measureText(line).width;
};

/**
 * The box a text covers, padding included. `at` is a corner, edge or center of this box, as set by
 * `align` (default `left`) and `baseline` (default `top`).
 */
export const textBox = (
  shape: TextShape,
  theme: Theme,
): { x: number; y: number; width: number; height: number } => {
  const lines = shape.text.split("\n");
  const font = fontOf(shape, theme);
  const widths = lines.map((line) => textWidth(line, font, shape.size ?? DEFAULT_TEXT_SIZE));
  const width = Math.ceil(Math.max(...widths)) + 2 * paddingOf(shape);
  const height = lines.length * lineHeightOf(shape) + 2 * paddingOf(shape);
  return {
    x: Math.round(shape.at.x - width * { left: 0, center: 0.5, right: 1 }[shape.align ?? "left"]),
    y: Math.round(
      shape.at.y - height * { top: 0, middle: 0.5, bottom: 1 }[shape.baseline ?? "top"],
    ),
    width,
    height,
  };
};

const paintText = (canvas: CanvasRenderingContext2D, shape: TextShape, theme: Theme): void => {
  const { x, y, width, height } = textBox(shape, theme);
  const align = shape.align ?? "left";
  const padding = paddingOf(shape);
  const lineHeight = lineHeightOf(shape);
  if (shape.background) {
    canvas.fillStyle = resolveColor(theme, shape.background);
    canvas.beginPath();
    canvas.roundRect(x, y, width, height, 4);
    canvas.fill();
  }
  canvas.fillStyle = resolveColor(theme, shape.color);
  canvas.font = fontOf(shape, theme);
  canvas.textAlign = align;
  canvas.textBaseline = "middle";
  const textX = { left: x + padding, center: x + width / 2, right: x + width - padding }[align];
  shape.text
    .split("\n")
    .forEach((line, i) => canvas.fillText(line, textX, y + padding + (i + 0.5) * lineHeight));
};

/** Draws one shape in CSS pixels. The canvas state is left as it was, also when it throws. */
export const paintShape = (canvas: CanvasRenderingContext2D, shape: Shape, theme: Theme): void => {
  canvas.save();
  try {
    switch (shape.kind) {
      case "path":
        paintPath(canvas, shape, theme);
        break;
      case "circle":
        paintCircle(canvas, shape, theme);
        break;
      case "text":
        paintText(canvas, shape, theme);
        break;
    }
  } finally {
    canvas.restore();
  }
};

const distanceToSegment = (point: Point, a: Point, b: Point): number => {
  const run = b.x - a.x;
  const rise = b.y - a.y;
  const along = ((point.x - a.x) * run + (point.y - a.y) * rise) / (run * run + rise * rise || 1);
  const t = Math.min(1, Math.max(0, along));
  return distance(point, { x: a.x + run * t, y: a.y + rise * t });
};

const isInsidePolygon = (point: Point, corners: readonly Point[]): boolean =>
  corners.reduce((inside, a, i) => {
    const b = corners.at(i - 1)!;
    const crosses =
      a.y > point.y !== b.y > point.y &&
      point.x < a.x + ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y);
    return crosses ? !inside : inside;
  }, false);

const isFilled = (shape: PathShape | CircleShape): boolean =>
  shape.fill !== undefined && shape.fillOpacity !== 0;

/** Whether `point` is on the visible part of a shape, or within `tolerance` pixels of it. */
export const hitShape = (shape: Shape, point: Point, tolerance: number, theme: Theme): boolean => {
  if (shape.inert) return false;
  switch (shape.kind) {
    case "path": {
      const { points, closed, stroke, width = 1 } = shape;
      if (isFilled(shape) && isInsidePolygon(point, points)) return true;
      const near = (a: Point, b: Point) => distanceToSegment(point, a, b) <= tolerance + width / 2;
      return (
        stroke !== undefined &&
        points.some((b, i) => (i > 0 || closed) && near(points.at(i - 1)!, b))
      );
    }
    case "circle": {
      const fromCenter = distance(point, shape.center);
      if (isFilled(shape) && fromCenter <= shape.radius + tolerance) return true;
      return (
        shape.stroke !== undefined &&
        Math.abs(fromCenter - shape.radius) <= tolerance + (shape.width ?? 1) / 2
      );
    }
    case "text": {
      const box = textBox(shape, theme);
      return (
        point.x >= box.x - tolerance &&
        point.x <= box.x + box.width + tolerance &&
        point.y >= box.y - tolerance &&
        point.y <= box.y + box.height + tolerance
      );
    }
  }
};
