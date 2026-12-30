import { atrIndicator } from "./atr";
import { bollingerIndicator } from "./bollinger";
import { emaIndicator } from "./ema";
import { ichimokuIndicator } from "./ichimoku";
import { macdIndicator } from "./macd";
import { rsiIndicator } from "./rsi";
import { smaIndicator } from "./sma";
import { stochasticIndicator } from "./stochastic";
import { supertrendIndicator } from "./supertrend";
import type { IndicatorDefinition } from "./types";
import { volumeIndicator } from "./volume";
import { vwapIndicator } from "./vwap";

/** The indicators every chart starts with, in the order the picker lists them. */
export const builtinIndicators = [
  smaIndicator,
  emaIndicator,
  bollingerIndicator,
  vwapIndicator,
  supertrendIndicator,
  ichimokuIndicator,
  volumeIndicator,
  rsiIndicator,
  macdIndicator,
  stochasticIndicator,
  atrIndicator,
] as readonly IndicatorDefinition[];
