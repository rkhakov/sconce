import type { Timeframe } from "../types";
import type { Scope } from "./types";

export const scopeKey = (scope: Scope, symbol: string, timeframe: Timeframe): string => {
  switch (scope) {
    case "chart":
      return "";
    case "symbol":
      return symbol;
    case "symbol+timeframe":
      return `${symbol}|${timeframe}`;
  }
};
