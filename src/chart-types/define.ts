import type { Fields } from "../fields";
import type { ChartTypeDefinition } from "./types";

/** Checks a chart type and infers the types of its option values. */
export const defineChartType = <const F extends Fields>(
  definition: ChartTypeDefinition<F>,
): ChartTypeDefinition<F> => definition;
