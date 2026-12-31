# Several charts in a grid

`ChartLayout` holds one to nine charts. `Workspace` always contains one, as `workspace.layout`, so everything here applies to both.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/layout-dark.png" />
  <img src="images/layout-light.png" alt="Four charts in a grid with a shared crosshair" />
</picture>

```ts
import { ChartLayout } from "svechka";

const layout = new ChartLayout(container, {
  layout: "4",
  sync: { crosshair: true, time: true },
  chart: { feed, timeframe: "1h", indicators: ["volume"] },
  charts: [
    { symbol: "BTCUSDT" },
    { symbol: "ETHUSDT" },
    { symbol: "BTCUSDT", timeframe: "1d" },
    { symbol: "SOLUSDT", chartType: "line" },
  ],
});
```

`chart` has the options that all charts start with. `charts` adds to them for each chart, in reading order. A chart that `charts` says nothing about opens on the symbol and timeframe of the active one.

## Grids

| Id     | Charts | Arrangement                       |
| ------ | ------ | --------------------------------- |
| `"1"`  | 1      | One chart                         |
| `"2h"` | 2      | Side by side                      |
| `"2v"` | 2      | Stacked                           |
| `"3h"` | 3      | Side by side                      |
| `"3v"` | 3      | Stacked                           |
| `"3l"` | 3      | One on the left, two on the right |
| `"3t"` | 3      | One on top, two below             |
| `"4"`  | 4      | Two rows of two                   |
| `"6"`  | 6      | Two rows of three                 |
| `"8"`  | 8      | Two rows of four                  |
| `"9"`  | 9      | Three rows of three               |

`layout.setLayout("2h")` changes the grid. Charts that no longer fit are remembered, and they come back when the grid grows again. They are also part of the saved state.

All rows have the same height and all columns the same width. The user cannot drag them.

## The active chart

One chart is active: the one that was clicked last. It has a frame in the accent color, and the toolbar acts on it.

```ts
layout.active.setMarket({ symbol: "XAUUSD" });
layout.setActive(2);
layout.on("activeChange", (chart) => console.log(chart.symbol));
```

`layout.maximize(1)` lets the second chart cover the others, and `layout.maximize(null)` shows them all again.

## What charts share

`sync` has four switches. All are off by default, and `layout.setSync({ symbol: true })` changes them later.

- `crosshair` shows the crosshair at the same time in every chart. Charts of the same symbol also share its price.
- `time` moves the charts together. Charts with the same timeframe show the same range. The others keep their zoom and end at the same time, or at their newest bar if that comes first.
- `symbol` and `timeframe` give every chart the symbol or timeframe that one of them changes to. Charts that come back into the grid get those of the active chart.

A minute chart does not follow a weekly chart without end. If the time is more than 10,000 bars before the first loaded bar, the minute chart stays where it is.

## Run code for each chart

Charts come and go with the grid. `onChart` runs for each new chart, and the function that it returns runs when that chart goes away.

```ts
import { ChartLayout } from "svechka";
import { attachLegend } from "svechka/ui";

new ChartLayout(container, {
  layout: "2h",
  chart: { feed, symbol: "BTCUSDT", timeframe: "1h" },
  onChart: (chart) => {
    chart.on("error", (error) => console.error(chart.symbol, error));
    return attachLegend(chart);
  },
});
```

You need to undo only what is outside the chart. Its own event listeners end with it.
