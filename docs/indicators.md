# Indicators

## Add and change

```ts
import { Chart } from "svechka";

const chart = new Chart(container, {
  feed,
  symbol: "BTCUSDT",
  timeframe: "1h",
  indicators: [
    "volume",
    { type: "ema", params: { length: 50 }, styles: { ema: { color: "series3", width: 2 } } },
  ],
});

const id = chart.indicators.add("rsi");
chart.indicators.update(id, { params: { length: 21 } });
chart.indicators.update(id, { visible: false });
chart.indicators.remove(id);
```

The `indicators` option is a starting point. Once a chart has indicators of its own, saved or changed by the user, those are used.

`params` are the parameters. `styles` changes how a plot looks, by the id of the plot. Both are merged with what is there.

## Built-in indicators

| Type         | Name                                  | Parameters and defaults                                                | Plots                                                            |
| ------------ | ------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `sma`        | Moving Average                        | `length` 20, `source` "close"                                          | `sma`                                                            |
| `ema`        | Exponential Moving Average            | `length` 20, `source` "close"                                          | `ema`                                                            |
| `bollinger`  | Bollinger Bands                       | `length` 20, `multiplier` 2, `source` "close"                          | `band`, `basis`, `upper`, `lower`                                |
| `vwap`       | Volume Weighted Average Price         | `anchor` "session", `source` "hlc3", `showBands` false, `multiplier` 1 | `vwap`, and with bands `band`, `upper`, `lower`                  |
| `supertrend` | Supertrend                            | `length` 10, `multiplier` 3                                            | `up`, `down`                                                     |
| `ichimoku`   | Ichimoku Cloud                        | `conversion` 9, `base` 26, `span` 52, `displacement` 26                | `cloud`, `conversion`, `base`, `lagging`, `leadingA`, `leadingB` |
| `volume`     | Volume                                | `showAverage` false, `length` 20                                       | `volume`, and `average` when shown                               |
| `rsi`        | Relative Strength Index               | `length` 14, `source` "close", `overbought` 70, `oversold` 30          | `overboughtLevel`, `middleLevel`, `oversoldLevel`, `rsi`         |
| `macd`       | Moving Average Convergence Divergence | `fast` 12, `slow` 26, `signal` 9, `source` "close"                     | `histogram`, `macd`, `signal`                                    |
| `stochastic` | Stochastic                            | `length` 14, `smoothing` 1, `signal` 3                                 | `upper`, `lower`, `k`, `d`                                       |
| `atr`        | Average True Range                    | `length` 14                                                            | `atr`                                                            |

`source` is `close`, `open`, `high`, `low`, `hl2`, `hlc3`, or `ohlc4`. The `anchor` of VWAP is `session`, `week`, or `month`.

## What the values are computed from

- **From the original bars.** Heikin Ashi and other chart types change only the picture. A moving average over Heikin Ashi candles is still the average of traded prices.
- **From the bars that are loaded.** An EMA 200 on 150 bars is empty. Averages that depend on all earlier bars, such as EMA and RSI, change slightly when older bars arrive.
- **Again after each change.** The chart recomputes all bars of an indicator when one bar changes. If that takes more than 8 milliseconds, the chart merges live updates so that recomputing takes up a fifth of the time. It never holds an update back for more than a second.

## A longer timeframe

An indicator can be computed on longer bars than the chart shows:

```ts
chart.indicators.add({ type: "ema", params: { length: 50 }, timeframe: "4h" });
```

The chart merges its own bars into 4-hour bars. It does not ask the feed for them. An EMA 50 on 4 hours therefore needs 200 hourly bars before it has a value.

Each value appears once its long bar has closed, so the line never shows what was not known at the time. A `timeframe` that is not longer than the chart's has no effect.

The `offset` of a plot then counts long bars. The chart takes the number of its own bars in a long one from the data, so a day of stocks counts as 7 hourly bars and not as 24.

## Write an indicator

The [README](../README.md#your-own-indicator) has a complete one. A definition has these parts:

- `type` is the id in saved states. Never change it.
- `placement` is `"overlay"` for the main pane or `"pane"` for a pane of its own. The user can move it later.
- `params` describes the settings. Each field has a `kind`: `number`, `boolean`, `select`, `color`, or `text`. TypeScript derives the type of the values from it.
- `plots` lists what is drawn. It may be a function of the parameters.
- `compute` returns one array per plot, by plot id, with one value per bar.

### Plots

| Kind        | Draws                                           | `compute` returns                                                             |
| ----------- | ----------------------------------------------- | ----------------------------------------------------------------------------- |
| `line`      | A line                                          | Values                                                                        |
| `dots`      | A dot per bar                                   | Values                                                                        |
| `histogram` | A column per bar, from zero                     | Values, or `{ values, colors }` where `colors` picks from the plot's `colors` |
| `fill`      | The area between two lines, named by `between`  | Nothing                                                                       |
| `level`     | A horizontal line at a number or at a parameter | Nothing                                                                       |

`NaN` leaves a gap. The price scale ignores infinite values. `offset` moves a plot to the right by a number of bars, or to the left when it is negative.

### Rules for `compute`

- It gets all bars and returns arrays of the same length.
- It must not keep anything between calls. The chart calls it with other bars at any time.
- If it or `plots` throws, the chart emits `error`, draws the rest, and tries again after the next change.

The context has the `timeframe` of the bars and the `timezone` in which days begin.

### Helpers

`sourceField` is the "Source" setting, and `sourceValues` reads that price from every bar. `sma`, `ema`, `rma`, `stdev`, `highest`, `lowest`, and `trueRange` take an array and return one. `gaps(n)` returns `n` times `NaN`.

```ts
import { defineIndicator, highest, lowest, registerIndicator, sourceValues } from "svechka";

registerIndicator(
  defineIndicator({
    type: "donchian",
    name: "Donchian Channels",
    shortName: "DC",
    placement: "overlay",
    params: {
      length: { kind: "number", label: "Length", default: 20, min: 1, max: 500, step: 1 },
    },
    plots: [
      { kind: "fill", id: "band", label: "Band", between: ["upper", "lower"], color: "series1" },
      { kind: "line", id: "upper", label: "Upper", color: "series1" },
      { kind: "line", id: "lower", label: "Lower", color: "series1" },
    ],
    compute: (bars, { length }) => ({
      upper: highest(sourceValues(bars, "high"), length),
      lower: lowest(sourceValues(bars, "low"), length),
    }),
  }),
);
```

### Numbers in the legend and on the axis

- `range` fixes the scale of a pane, as 0 to 100 does for RSI. Without it the scale fits the values in view.
- `precision` fixes the number of decimals. Without it an overlay uses the price format, and a pane uses as many decimals as its values need.
- `compact` writes 1.2M instead of 1,200,000.
- `ownScale` is for overlays that are not prices, such as volume. The value is the share of the pane that the tallest column takes, measured from the bottom.
