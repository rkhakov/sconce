# Svechka

<a href="https://rkhakov.github.io/svechka/"><img src="docs/images/logo.svg" alt="The Svechka website" width="330" /></a>

Svechka is a TypeScript library that draws financial charts in a web page: candles and other price series, indicators, drawing tools, and grids of up to nine charts. It works with plain JavaScript, React, Vue, and Svelte, and as a web component.

Svechka is for analysis only. It has no orders, positions, or alerts, and it never requests data. Your code hands over the bars.

[Try it on the website](https://rkhakov.github.io/svechka/).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/workspace-dark.png" />
  <img src="docs/images/workspace-light.png" alt="An hourly candle chart with volume, two moving averages, RSI, a Fibonacci retracement and a rectangle, between a top bar and a column of drawing tools" />
</picture>

- [Chart types](docs/chart-types.md): candles, hollow candles, bars, line, area, baseline, and Heikin Ashi. The price scale is linear, logarithmic, percent, or indexed.
- [Indicators](docs/indicators.md): SMA, EMA, Bollinger Bands, VWAP, Supertrend, Ichimoku, volume, RSI, MACD, Stochastic, and ATR.
- [Drawing tools](docs/drawings.md): trend line, ray, extended line, horizontal and vertical line, channel, rectangle, Fibonacci retracement, text, arrow, and measure.
- You can register [an indicator](#your-own-indicator), [a drawing tool](#your-own-drawing-tool), or [a chart type](docs/chart-types.md#write-a-chart-type) of your own.
- Undo, saved state as plain JSON, and export to PNG.
- An interface in English or Russian, in light or dark, that works with a mouse, a keyboard, and a finger. You can also [build your own](docs/ui.md#build-your-own-toolbar).
- No runtime dependencies. MIT license.

## Install

```sh
npm install svechka
```

The components need React 18, Vue 3.5.10, or Svelte 5, or later.

## Quick start

A chart fills its container, so give the container a height. `Workspace` is a chart with toolbars, dialogs, and a legend. `Chart` is the same chart without them.

### Plain JavaScript or TypeScript

```ts
import { Workspace } from "svechka/ui";

const bars = [
  { time: Date.UTC(2026, 0, 5), open: 100, high: 104, low: 99, close: 103, volume: 1200 },
  { time: Date.UTC(2026, 0, 6), open: 103, high: 105, low: 101, close: 102, volume: 900 },
  { time: Date.UTC(2026, 0, 7), open: 102, high: 108, low: 102, close: 107, volume: 1500 },
];

new Workspace(document.getElementById("chart")!, {
  chart: { symbol: "ACME", timeframe: "1d", data: bars, indicators: ["volume"] },
});
```

`time` is the moment the bar opened, in UTC milliseconds.

### React

```tsx
import type { BarInput } from "svechka";
import { Workspace } from "svechka/react";

export const PriceChart = ({ bars }: { bars: BarInput[] }) => (
  <Workspace
    style={{ height: 480 }}
    chart={{ symbol: "ACME", timeframe: "1d", data: bars, indicators: ["volume"] }}
  />
);
```

`svechka/react` also has `Chart`, whose props are the [chart options](docs/api.md#chartoptions). Its `ref` is the `Chart` instance.

### Vue

```vue
<script setup lang="ts">
import type { BarInput } from "svechka";
import { Chart } from "svechka/vue";

defineProps<{ bars: BarInput[] }>();
</script>

<template>
  <Chart
    style="height: 480px"
    symbol="ACME"
    timeframe="1d"
    :data="bars"
    @crosshair="(at) => console.log(at?.price)"
  />
</template>
```

### Svelte

```svelte
<script lang="ts">
  import type { BarInput } from "svechka";
  import { Chart } from "svechka/svelte";

  let { bars }: { bars: BarInput[] } = $props();
</script>

<Chart style="height: 480px" symbol="ACME" timeframe="1d" data={bars} />
```

### Web component

```html
<svechka-chart symbol="ACME" timeframe="1d" style="height: 480px"></svechka-chart>

<script type="module">
  import "svechka/element";

  document.querySelector("svechka-chart").data = await (await fetch("/bars.json")).json();
</script>
```

Without a bundler, load `dist/svechka.global.js` with a script tag. It defines the element and puts every export on `window.Svechka`.

The [examples](examples) folder has a page for each of these. Run `pnpm dev` and open the address it prints.

## Load data with a datafeed

Pass a `feed` instead of `data` when the user can change the symbol or timeframe, or scroll back in time. Only `getBars` is required.

```ts
import type { BarInput, Datafeed } from "svechka";
import { Workspace } from "svechka/ui";

const feed: Datafeed = {
  async getBars({ symbol, timeframe, before, limit, signal }) {
    const query = new URLSearchParams({ symbol, timeframe, limit: String(limit) });
    if (before !== undefined) query.set("before", String(before));
    const response = await fetch(`/api/bars?${query}`, { signal });
    if (!response.ok) throw new Error(`The server answered ${response.status}`);
    const bars: BarInput[] = await response.json();
    return { bars, hasMore: bars.length === limit };
  },
};

new Workspace(document.getElementById("chart")!, {
  chart: { feed, symbol: "BTCUSDT", timeframe: "1h" },
});
```

The feed can also send live bars, describe symbols, and answer the symbol search. See [Load data](docs/datafeed.md).

## Several charts

One `Workspace` holds up to nine charts. Each has its own symbol, timeframe, indicators, and drawings. `sync` lists what they share.

```ts
import { Workspace } from "svechka/ui";

const workspace = new Workspace(container, {
  layout: "4",
  sync: { crosshair: true, time: true },
  chart: { feed, timeframe: "1h", indicators: ["volume"] },
  charts: [
    { symbol: "BTCUSDT" },
    { symbol: "ETHUSDT" },
    { symbol: "SOLUSDT", chartType: "area" },
    { symbol: "BTCUSDT", timeframe: "1d" },
  ],
});
```

`workspace.layout.maximize(0)` lets the first chart cover the others, and `maximize(null)` shows them all again. The layout menu in the top bar offers the grids, the `sync` switches, and maximizing to the user. [Several charts in a grid](docs/layouts.md) describes all of them. To get a grid without the toolbars, use `ChartLayout`.

## Save what the user does

`persist` restores a saved state and then saves after every change. This one keeps the state in the browser:

```ts
import { localStorageStore, persist } from "svechka";
import { Workspace } from "svechka/ui";

const workspace = new Workspace(container, {
  chart: { feed, symbol: "BTCUSDT", timeframe: "1h" },
});
await persist(workspace.layout, localStorageStore("my-charts"));
```

To save to a server, write an object with `load` and `save`. See [Save and restore](docs/state.md).

## Events

`on` returns the function that stops listening. All events are in the [API reference](docs/api.md#chartevents).

```ts
const stop = chart.on("crosshair", (at) => {
  console.log(at ? `${new Date(at.time).toISOString()} ${at.price}` : "The pointer left");
});
chart.on("marketChange", ({ symbol, timeframe }) => console.log(symbol, timeframe));
chart.on("error", (error) => console.error(error));
stop();
```

## Theme

Colors follow the CSS `color-scheme` of the page. To change one, set its variable on the container or on any element above it.

```css
.my-chart {
  --svechka-background: var(--card);
  --svechka-up: oklch(0.6 0.13 160);
  --svechka-font: "Inter", sans-serif;
}
```

| Variable                                   | What it colors                                |
| ------------------------------------------ | --------------------------------------------- |
| `--svechka-background`                     | The chart                                     |
| `--svechka-panel`                          | Toolbars, menus, and dialogs                  |
| `--svechka-text`                           | Main text                                     |
| `--svechka-muted`                          | Axis labels and secondary text                |
| `--svechka-grid`                           | Grid lines                                    |
| `--svechka-border`                         | Lines between panes, axes, and toolbars       |
| `--svechka-crosshair`                      | Crosshair lines                               |
| `--svechka-label`, `--svechka-labelText`   | The crosshair's labels on the axes            |
| `--svechka-up`, `--svechka-down`           | Rising and falling bars                       |
| `--svechka-accent`                         | Selection, focus, and new drawings            |
| `--svechka-series1` to `--svechka-series8` | Indicator lines                               |
| `--svechka-font`                           | Not a color: the font of the chart and its UI |
| `--svechka-radius`                         | Not a color: the corner radius of UI controls |

[Theming](docs/theming.md) has the default values and explains how to follow a `.dark` class.

## Your own indicator

An indicator describes its parameters and its plots, and computes one value per bar. The settings dialog, the legend, and the saved state use the same description.

```ts
import { defineIndicator, registerIndicator, sourceField, sourceValues } from "svechka";

registerIndicator(
  defineIndicator({
    type: "roc",
    name: "Rate of Change",
    shortName: "ROC",
    placement: "pane",
    params: {
      length: { kind: "number", label: "Length", default: 10, min: 1, max: 500, step: 1 },
      source: sourceField(),
    },
    plots: [
      { kind: "level", id: "zero", label: "Zero", value: 0, color: "muted", dash: "dashed" },
      { kind: "line", id: "roc", label: "ROC", color: "series1", width: 1.5 },
    ],
    compute(bars, { length, source }) {
      const prices = sourceValues(bars, source);
      // The first bars have nothing to compare with. NaN leaves a gap there.
      return { roc: prices.map((price, i) => (price / (prices[i - length] ?? NaN) - 1) * 100) };
    },
  }),
);
```

Register it before you create a chart. Then add it with `indicators: ["roc"]` or from the **Indicators** dialog. More in [Indicators](docs/indicators.md).

## Your own drawing tool

A drawing tool turns its anchors into shapes. What you return is painted, and it is also what the user can click.

```ts
import { defineDrawing, registerDrawing } from "svechka";

registerDrawing(
  defineDrawing({
    type: "horizontalRay",
    name: "Horizontal ray",
    icon: '<circle cx="5" cy="12" r="2"/><path d="M7 12h14"/>',
    points: 1,
    style: {
      color: { kind: "color", label: "Color", default: "accent" },
      width: { kind: "number", label: "Width", default: 2, min: 1, max: 8, step: 1 },
    },
    shapes({ anchors, points, style, view }) {
      const { x, y } = points[0]!;
      if (x > view.width) return [];
      const end = { x: view.width, y };
      return [
        { kind: "path", points: [{ x, y }, end], stroke: style.color, width: style.width },
        {
          kind: "text",
          text: view.formatPrice(anchors[0]!.price),
          at: { x: end.x - 6, y: y - 3 },
          align: "right",
          baseline: "bottom",
          color: style.color,
          size: 11,
        },
      ];
    },
  }),
);
```

Register it before you create a chart. The drawing bar of a `Workspace` then has a button for it. In a bare `Chart`, call `chart.drawings.setTool("horizontalRay")`. More in [Drawings](docs/drawings.md).

## Limits

- One price series per chart. You cannot lay a second symbol over the first.
- The price axis is on the right, and there is one per pane.
- Indicators are computed from the original bars, also when the chart shows Heikin Ashi. An indicator on a longer timeframe is computed from the bars that are loaded.
- A drawing's anchors sit on bars, not between them.
- Chart types draw one item per bar. Renko, Kagi, and point and figure charts are not possible.

## Browsers

Svechka works in Chrome, Edge, Safari, and Firefox. It uses CSS `light-dark()` and the Popover API, so it needs Chrome or Edge 123, Safari 17.5, Firefox 125, or later.

## Size

| What you import                 | Minified | Gzipped |
| ------------------------------- | -------- | ------- |
| `Chart` from `svechka`          | 92 KB    | 33 KB   |
| `Workspace` from `svechka/ui`   | 155 KB   | 53 KB   |
| `Workspace` with Russian (`ru`) | 165 KB   | 56 KB   |

A production build with Vite 8 grows by about this much. The React, Vue, and Svelte components add 2 KB, or 1 KB gzipped.

## Documentation

- [Put Svechka into an existing React or Next.js app](docs/integration.md)
- [Load data](docs/datafeed.md)
- [Save and restore](docs/state.md)
- [Theming](docs/theming.md)
- [The interface and your own toolbar](docs/ui.md)
- [Several charts in a grid](docs/layouts.md)
- [Indicators](docs/indicators.md)
- [Drawings](docs/drawings.md)
- [Chart types](docs/chart-types.md)
- [API reference](docs/api.md)
- [Contributing](CONTRIBUTING.md) and the [changelog](CHANGELOG.md)

## License

[MIT](LICENSE)
