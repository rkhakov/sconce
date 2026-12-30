import type { Fields } from "../fields";
import { createRegistry } from "../registry";
import { builtinChartTypes } from "./builtin";
import type { ChartTypeDefinition } from "./types";

export const chartTypeRegistry = createRegistry<ChartTypeDefinition>(builtinChartTypes);

/** Makes a chart type available to every chart on the page, by its `type`. */
export const registerChartType = <F extends Fields>(definition: ChartTypeDefinition<F>): void =>
  chartTypeRegistry.register(definition);
