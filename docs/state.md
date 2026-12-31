# Save and restore

Everything a user sets up in a chart is one plain JSON object: symbol, timeframe, chart type, scale, zoom, pane heights, indicators with their settings, and drawings.

Bars, markers, overlays, and settings such as `timezone`, `locale`, and `theme` are not part of it. They belong to your app.

## Save after every change

`persist` loads the saved state into the chart and then saves after each change. It works with a `Chart`, and with a `ChartLayout`, which is also what `workspace.layout` is.

```ts
import { localStorageStore, persist } from "svechka";

const stop = await persist(layout, localStorageStore("my-charts"), {
  delay: 1000,
  onError: (error) => console.warn("Charts were not saved", error),
});
```

It waits until nothing has changed for `delay` milliseconds, 500 by default. It also saves when the page is left and when the chart is destroyed. Call `stop` to end it earlier. `stop` saves what is pending.

## Save to a server

A store is an object with `load` and `save`. Both may be asynchronous. `load` returns `null` when there is nothing yet.

```ts
import type { StateStore } from "svechka";

export const serverStore = (url: string): StateStore<unknown> => ({
  async load() {
    const response = await fetch(url);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`The server answered ${response.status}`);
    return response.json();
  },
  async save(state) {
    const response = await fetch(url, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(state),
      keepalive: true,
    });
    if (!response.ok) throw new Error(`The server answered ${response.status}`);
  },
});
```

Two details matter here:

- **A failed `load` must throw.** `persist` then reports the error and does not save anything, so a chart that never saw the user's work cannot replace it. Return `null` only when you know that nothing is stored.
- **`keepalive`.** It lets the last request finish after the user closes the page. Browsers refuse such requests above 64 KB. A state with a few hundred drawings can reach that size, so leave `keepalive` out if your users draw that much.

`persist` waits for one save to finish before it starts the next. The only exception is the save when the user leaves the page, which cannot wait. Two charts do not wait for each other. If one chart closes and another opens with the same state, let `load` wait for the last `save`, as the store in the [integration guide](integration.md#save-the-users-work) does.

A stored state that loads but is not valid is reported and then replaced by the next save.

Each chart saves its whole state, and the last save wins. When the same page is open in two tabs, an edit in one tab therefore removes what the user has drawn in the other one since. `localStorageStore` does not prevent that. If your users work in several tabs, merge the drawings on your server.

## Export and import

`getState` returns the state and `setState` restores one. `setState` checks its input, so you can pass it a parsed file from a user.

```ts
import { StateError } from "svechka";

const json = JSON.stringify(layout.getState());

const open = (text: string) => {
  try {
    layout.setState(JSON.parse(text));
  } catch (error) {
    if (error instanceof StateError) alert(error.message);
    else throw error;
  }
};
```

The message names the place, for example `Invalid saved state: state.charts[0].timeframe must be a timeframe`. A state that is refused changes nothing in the chart.

To start a chart with a state, pass it as the `state` option. It wins over the options it covers. To check a state without a chart, use `parseChartState` or `parseLayoutState`.

## Which drawings belong to which market

By default, drawings are kept per symbol. The user draws on BTCUSDT, moves to ETHUSDT, and finds the drawings again on the way back. Indicators are kept once for the chart. `drawingScope` and `indicatorScope` change this:

| Scope                | One set for                   |
| -------------------- | ----------------------------- |
| `"chart"`            | The chart, whatever it shows  |
| `"symbol"`           | Each symbol                   |
| `"symbol+timeframe"` | Each symbol in each timeframe |

```ts
import { Chart } from "svechka";

new Chart(container, {
  feed,
  symbol: "BTCUSDT",
  timeframe: "1h",
  drawingScope: "symbol+timeframe",
  indicatorScope: "symbol",
  indicators: ["volume"],
});
```

`indicators` is what a market starts with when it has no set of its own yet. An empty set counts as a set, so indicators that the user removed do not come back.

Choose the scopes once. They decide the keys in the saved state, and sets that were saved under another scope are not found.

## Undo

`chart.history` covers drawings and indicators, and keeps 200 steps. It does not cover zoom, the chart type, or colors. `setState` clears it.

To make several changes one step, put them between `begin` and `commit`. `cancel` takes them back.

```ts
chart.history.begin();
chart.indicators.add("rsi");
chart.indicators.add("macd");
chart.history.commit();

chart.history.undo();
```

## Plugins and versions

A state may name an indicator, a drawing tool, or a chart type that is not registered. The chart leaves it out of the picture and keeps it in the state, so nothing is lost when a plugin is missing.

Drawings remember times and prices, not pixels. When the user changes the timeframe, an anchor moves to the bar that holds its time, or to the next one when the market was closed.

`version` is 1. A state with another version is refused.
