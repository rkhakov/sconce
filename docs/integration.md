# Put Svechka into an existing React or Next.js app

This guide is for an app that already has its own data, theme, and users. The example is a page that shows one closed trade: candles around it, a marker for each fill, and a line from entry to exit.

## The component

```tsx
"use client";

import { persist, type BarInput, type Marker, type Overlay, type Timeframe } from "svechka";
import { Chart } from "svechka/react";
import { useMemo } from "react";
import { chartStore } from "./chart-store";

export interface Fill {
  id: string;
  side: "buy" | "sell";
  quantity: number;
  price: number;
  /** ISO 8601 with a zone, such as 2026-01-05T14:31:07Z. */
  executedAt: string;
}

export interface Trade {
  symbol: string;
  openedAt: string;
  closedAt: string;
  entryPrice: number;
  exitPrice: number;
  /** Ready to show, such as "+$412.50". */
  result: string;
  won: boolean;
}

const fillMarkers = (fills: Fill[], hidden: boolean): Marker[] =>
  fills.map(({ id, side, quantity, executedAt }) => ({
    id,
    time: Date.parse(executedAt),
    position: side === "buy" ? "below" : "above",
    shape: side === "buy" ? "arrowUp" : "arrowDown",
    color: side === "buy" ? "up" : "down",
    text: hidden ? "" : String(quantity),
  }));

const tradeLine =
  (trade: Trade, hidden: boolean): Overlay =>
  (view) => {
    const from = { x: view.x(Date.parse(trade.openedAt)), y: view.y(trade.entryPrice) };
    const to = { x: view.x(Date.parse(trade.closedAt)), y: view.y(trade.exitPrice) };
    const color = trade.won ? "up" : "down";
    return [
      { kind: "path", points: [from, to], stroke: color, width: 2, dash: "dashed", arrow: true },
      {
        kind: "text",
        text: hidden ? "•••" : trade.result,
        at: { x: to.x + 10, y: to.y },
        baseline: "middle",
        color: "background",
        background: color,
      },
    ];
  };

const maskPrice = () => "•••";

export const TradeChart = ({
  trade,
  fills,
  bars,
  timeframe,
  timeZone,
  hidden = false,
}: {
  trade: Trade;
  fills: Fill[];
  bars: BarInput[];
  timeframe: Timeframe;
  timeZone: string;
  hidden?: boolean;
}) => {
  const scaleMode = hidden ? "percent" : "linear";
  const markers = useMemo(() => fillMarkers(fills, hidden), [fills, hidden]);
  const overlays = useMemo(() => ({ trade: tradeLine(trade, hidden) }), [trade, hidden]);
  return (
    <Chart
      className="trade-chart"
      symbol={trade.symbol}
      timeframe={timeframe}
      data={bars}
      timezone={timeZone}
      indicators={["volume"]}
      markers={markers}
      overlays={overlays}
      formatPrice={hidden ? maskPrice : null}
      scaleMode={scaleMode}
      wheelZoom={false}
      onReady={(chart) => {
        const from = Date.parse(trade.openedAt);
        const to = Date.parse(trade.closedAt);
        const margin = Math.max((to - from) / 2, 30 * 60_000);
        const showTrade = () => chart.setVisibleRange({ from: from - margin, to: to + margin });
        showTrade();
        // Once more after restoring, because a saved state has its own zoom.
        const store = chartStore({ symbol: trade.symbol, timeframe, scaleMode });
        void persist(chart, store).then(showTrade);
      }}
    />
  );
};
```

```css
.trade-chart {
  height: 480px;
}
```

The sections below explain the parts. `chart-store` is in [Save the user's work](#save-the-users-work).

The chart is created once and then follows its props. A new symbol or timeframe empties it and shows the newest bars, not the trade. Give the component a `key` with the id of the trade and the timeframe, such as ``key={`${trade.id} ${timeframe}`}``. Each trade then gets a chart of its own that runs `onReady`.

Keep `feed`, `data`, `markers`, `overlays`, and `formatPrice` the same between renders unless they changed. A feed that is made during a render loads everything again each time. That is why the example has `useMemo` and a `maskPrice` outside the component. `indicators` is read once, so it can be written inline.

## Next.js

`svechka/react` is marked with `"use client"` and can be imported on the server. There the component renders an empty `<div>`, and the chart appears in the browser. You do not need `dynamic` with `ssr: false`, although it does keep the library out of the first bundle of the page.

In a module that every page loads, such as a list of all user settings, import only types from `svechka`. A value such as `parseLayoutState` brings most of the library along. Check a saved state where the chart is.

## Bars and fills

- `time` is in UTC milliseconds. Pass `Date.parse(...)` or `date.getTime()`. A time in seconds puts the chart into January 1970.
- A fill's time can be exact to the second. The marker goes to the bar that holds it.
- A fill before the first bar or after the last one has no marker. Load bars from a little before the trade to a little after it.
- A fill outside trading hours goes to the last bar before it. If that is wrong for your data, leave such fills out and list them next to the chart.
- The price axis fits the candles, not the fills. When the candles come from another venue than the fills, the line may start outside of the view.

To jump from a table row to a fill, keep a `ref` to the chart and call `chart.current?.scrollToMarker(fill.id)`. The zoom stays as it is. To zoom in as well, call `setVisibleRange` with the times of the bars around the fill. In the other direction, `on={{ markerClick: ({ id }) => … }}` tells you which marker was clicked.

## Colors

Map the variables of your app on the class of the chart:

```css
.trade-chart {
  --svechka-background: var(--card);
  --svechka-panel: var(--popover);
  --svechka-text: var(--foreground);
  --svechka-muted: var(--muted-foreground);
  --svechka-border: var(--border);
  --svechka-grid: color-mix(in srgb, var(--border) 50%, transparent);
  --svechka-accent: var(--primary);
  --svechka-up: var(--profit);
  --svechka-down: var(--loss);
}
```

If your variables hold only the numbers, as in older Tailwind themes, write `hsl(var(--card))`.

A `.dark` class on `<html>` or `<body>` needs one more line, because the colors that you did not map follow `color-scheme`:

```css
.dark {
  color-scheme: dark;
}
```

The chart notices when the class changes and repaints. You do not need a `MutationObserver` or a new chart. If the class is on another element, call `chart.refreshTheme()` after you change it.

## Time zones

`timezone` is the user's zone, and the time axis of intraday bars is in it. Pass the zone from the user's settings, or leave it out to use the browser's.

`exchangeTimezone` decides the date of daily bars and the moment at which VWAP restarts. For US stocks, set it to `"America/New_York"` if your daily bars are stamped at midnight in New York. Leave it out if they are stamped at midnight UTC. The [datafeed guide](datafeed.md#time-zones) explains why.

## Prices

The chart counts the decimals in your bars. Set `priceFormat` when you know better, for example for a contract with a tick size of 0.25:

```ts
chart.setOptions({ priceFormat: { precision: 2, minMove: 0.25 } });
```

`formatPrice` replaces the text of every price on the main pane, in its legend, and in drawings. Use it for a currency sign, or to hide prices in a privacy mode. The example also switches the axis to percent, so that the chart still says something.

A privacy mode has to cover the rest as well:

- Texts that you pass yourself, in markers and overlays. The example masks them.
- Indicators in a pane of their own. ATR and MACD print values in the unit of the price, and `formatPrice` does not change them. Do not offer them in this mode.
- The saved state. It holds the prices of drawings.

## Replay

Pass a shorter list of bars. The view stays where it is, and indicators see only what is on the chart.

```tsx
import type { BarInput } from "svechka";
import { Chart } from "svechka/react";
import { useMemo, useState } from "react";

export const Replay = ({ bars }: { bars: BarInput[] }) => {
  const [count, setCount] = useState(Math.ceil(bars.length / 2));
  const shown = useMemo(() => bars.slice(0, count), [bars, count]);
  return (
    <>
      <Chart style={{ height: 480 }} symbol="ACME" timeframe="5m" data={shown} />
      <input
        type="range"
        min={1}
        max={bars.length}
        value={count}
        onChange={(event) => setCount(event.target.valueAsNumber)}
      />
    </>
  );
};
```

Markers after the last bar disappear by themselves. An overlay does not, so a trade line has to check whether its end has been reached:

```ts
chart.setOverlay("trade", (view) => {
  const closedAt = Date.UTC(2026, 0, 5, 16, 40);
  if (view.indexOf(closedAt) >= view.bars.length) return [];
  const x = view.x(closedAt);
  return [
    {
      kind: "path",
      points: [
        { x, y: 0 },
        { x, y: view.height },
      ],
      stroke: "muted",
    },
  ];
});
```

To play the bars one by one, a timer that raises `count` is enough. When the user jumps far back, call `scrollToEnd()` on the chart to bring the last bar into view.

## Save the user's work

`persist` in the example restores the user's indicators, drawings, and settings and saves each change. Its store talks to your backend:

```ts chart-store.ts
import type { ChartState, StateStore } from "svechka";

/** One state per user. The backend knows the user from the session. */
const URL = "/api/chart-state";

/** The last save. The chart of the next trade opens while the one before it still saves. */
let saving: Promise<unknown> = Promise.resolve();

/** `fixed` is what the page decides. It wins over what was saved. */
export const chartStore = (fixed: Partial<ChartState>): StateStore<unknown> => ({
  async load() {
    await saving;
    const response = await fetch(URL);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`The server answered ${response.status}`);
    return { ...(await response.json()), ...fixed };
  },
  async save(state) {
    const request = fetch(URL, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(state),
      keepalive: true,
    });
    // A save that failed is reported below. It must not stop the next chart from loading.
    saving = request.catch(() => {});
    const response = await request;
    if (!response.ok) throw new Error(`The server answered ${response.status}`);
  },
});
```

A saved state names the market and the price scale that the user saw last. On this page the trade and the privacy mode decide those, so the component passes them as `fixed`. Without that, the chart would move to the old market and drop the bars you passed.

Destroying a chart saves what is pending, and the next chart loads in the same moment. `saving` makes it wait. Without that it could load the state from before the last edit and then save it over the newer one.

Drawings are kept per symbol, so the user finds their lines again on the next trade in the same symbol. For one state per trade, put the id of the trade into the URL.

[Save and restore](state.md#save-to-a-server) explains what happens when loading fails, and `keepalive`.

## Toolbars and Russian

Use `Workspace` instead of `Chart` to give the user drawing tools and settings. The options of the chart move into the `chart` prop:

```tsx
import { ru, type TopBarItem } from "svechka/ui";
import { Workspace } from "svechka/react";
import type { BarInput } from "svechka";

const TOP_BAR: TopBarItem[] = ["chartType", "indicators", "history", "screenshot"];

export const TradeWorkspace = ({ bars, language }: { bars: BarInput[]; language: "en" | "ru" }) => (
  <Workspace
    className="trade-chart"
    topBar={TOP_BAR}
    messages={language === "ru" ? ru : undefined}
    chart={{ symbol: "ACME", timeframe: "5m", data: bars, locale: language }}
    onReady={({ layout }) => console.log(layout.active.symbol)}
  />
);
```

Another language builds a new workspace that keeps the state but starts at the newest bars. `onReady` runs again, so set the visible range there, as in the first example.

For `persist`, pass `workspace.layout`. Its state holds a list of charts, so `load` has to put the fixed values into each entry of `charts`.
