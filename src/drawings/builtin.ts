import { arrow } from "./arrow";
import { channel } from "./channel";
import { extendedLine } from "./extended-line";
import { fibRetracement } from "./fib-retracement";
import { horizontalLine } from "./horizontal-line";
import { measure } from "./measure";
import { ray } from "./ray";
import { rectangle } from "./rectangle";
import { text } from "./text";
import { trendLine } from "./trend-line";
import type { DrawingDefinition } from "./types";
import { verticalLine } from "./vertical-line";

/** The drawing tools that ship with the library, in toolbar order. */
export const builtinDrawings: readonly DrawingDefinition[] = [
  trendLine,
  ray,
  extendedLine,
  horizontalLine,
  verticalLine,
  channel,
  rectangle,
  fibRetracement,
  text,
  arrow,
  measure,
];
