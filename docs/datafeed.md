# Load data

A chart gets its bars in one of two ways:

- **From a datafeed.** You pass an object that loads bars on request. The chart asks for them when the user changes the market or scrolls into the past.
- **From your code.** You pass `data`, or call `setData` and `updateBar`. Use this when your app already has the bars.

## Bars

```ts
import type { BarInput } from "svechka";

const bar: BarInput = {
  time: Date.UTC(2026, 0, 5, 14, 30),
  open: 101.2,
  high: 101.9,
  low: 100.8,
  close: 101.5,
  volume: 5400,
};
```

- `time` is the moment the bar opened, in UTC milliseconds. If your data is in seconds, multiply by 1000.
- `volume` is optional. A missing volume counts as 0.
- Send bars in ascending order. Other orders work too, but the chart has to sort them. Of two bars with the same time the later one stays.
- A bar whose time or price is not a finite number is left out, and the chart emits `error` with the number of such bars.
- Do not send bars for nights, weekends, or minutes without trades. Bars are spaced evenly, so gaps in time take no room.

## Timeframes

A timeframe is a whole number and a unit: `"30s"`, `"5m"`, `"4h"`, `"1d"`, `"1w"`, `"1M"`. Minutes are `m` and months are `M`. Any count works as long as your data has it. The chart does not build bars of one timeframe from another. If you need that, `resample` does it:

```ts
import { resample, type Bar } from "svechka";

const toHours = (minutes: Bar[]) => resample(minutes, "1h", "UTC");
```

The last argument is the time zone in which days, weeks, and months begin.

## Write a datafeed

```ts
import type { BarInput, Datafeed, SymbolInfo } from "svechka";

const get = async <T>(path: string, signal?: AbortSignal): Promise<T> => {
  const response = await fetch(path, signal ? { signal } : {});
  if (!response.ok) throw new Error(`The server answered ${response.status}`);
  return response.json() as Promise<T>;
};

export const feed: Datafeed = {
  async getBars({ symbol, timeframe, before, limit, signal }) {
    const query = new URLSearchParams({ symbol, timeframe, limit: String(limit) });
    if (before !== undefined) query.set("before", String(before));
    const bars = await get<BarInput[]>(`/api/bars?${query}`, signal);
    return { bars, hasMore: bars.length === limit };
  },

  subscribe({ symbol, timeframe }, onBar) {
    const socket = new WebSocket(`wss://example.com/bars/${symbol}/${timeframe}`);
    socket.onmessage = ({ data }) => onBar(JSON.parse(data));
    return () => socket.close();
  },

  resolveSymbol: (symbol) => get<SymbolInfo>(`/api/symbols/${encodeURIComponent(symbol)}`),

  searchSymbols: (query) => get<SymbolInfo[]>(`/api/symbols?q=${encodeURIComponent(query)}`),
};
```

### `getBars`

The first request has no `before`. Answer it with the newest bars. Later requests ask for bars with `time < before`. The chart sends one when fewer than 100 loaded bars are left of the view. When the user zooms out, it stops once 10,000 bars are in view.

`limit` is 1000. You may return more or fewer bars. Set `hasMore` to `false` when nothing older exists, or the chart asks again. A page without older bars ends the loading as well.

`signal` is aborted when the user moves to another market before the answer arrives. Pass it to `fetch`.

When the first request fails, the chart's status becomes `error`, and the legend shows the message with a **Retry** button. When a request for older bars fails, the chart emits `error` and stops asking until `reload()`.

### `subscribe`

The chart calls `subscribe` after the first page has loaded. Send the current bar each time it changes, with the same `time`. When a new bar begins, send it with its own `time`. A bar older than the last one replaces the bar with the same time. If there is none, it is ignored.

Return the function that stops the updates, not a promise, so `subscribe` cannot be `async`. If that function throws, the chart emits `error`.

Bars that were missed while a connection was down are not filled in. Call `chart.reload()` after you reconnect.

### `resolveSymbol`

It describes the symbol. Every field but `symbol` is optional. A description with an unknown `timezone` or an impossible `priceFormat` is reported with `error` and not used.

| Field                      | What the chart does with it                                               |
| -------------------------- | ------------------------------------------------------------------------- |
| `priceFormat`              | Decimals on the axis, and the price step that drawings land on            |
| `timezone`                 | The zone in which the exchange counts days. See [time zones](#time-zones) |
| `timeframes`               | The timeframes that the interface offers for this symbol                  |
| `name`, `exchange`, `type` | Shown in the symbol search                                                |

Without a `priceFormat` the chart counts the decimals in the newest 300 bars. It shows at least 2, or none when all prices are whole numbers above 1000. A price that was never rounded keeps 8 digits. A calculated price such as `110.19543279` shows as `110.19543`. Round such prices or set `priceFormat`.

### `searchSymbols`

It answers the symbol dialog. An empty query is a request for a first list. Without this method the dialog accepts any text.

## Pass the bars yourself

```ts
import { Chart, type BarInput } from "svechka";

const chart = new Chart(container, { symbol: "ACME", timeframe: "15m", data: bars });

const onTick = (bar: BarInput) => chart.updateBar(bar);
```

`setData` replaces all bars. When the new list continues the old one at either end, the view stays where it is. Otherwise the chart moves to the newest bar.

Without a feed the chart cannot load another market by itself. `setMarket` empties it, and so does a click on another symbol or timeframe in the interface. Listen to `marketChange` and pass the new bars:

```ts
chart.on("marketChange", async ({ symbol, timeframe }) => {
  const response = await fetch(`/api/bars?symbol=${symbol}&timeframe=${timeframe}`);
  const bars = await response.json();
  // The user may have moved on while this was loading.
  if (chart.symbol === symbol && chart.timeframe === timeframe) chart.setData(bars);
});
```

The interface offers only the current timeframe in this case. List the others in the `timeframes` option of `Workspace`.

[examples/host-data](../examples/host-data) uses `setData` and `updateBar` to replay a day.

## Time zones

Three settings decide which dates the user sees.

- `timezone` is the user's zone. Intraday bars are labeled in it. The default is the zone of the browser.
- `exchangeTimezone` is the zone in which the market counts days. Daily, weekly, and monthly bars are dated in it, VWAP restarts by it, and indicators on a longer timeframe group bars by it. The default is UTC. A `timezone` from `resolveSymbol` wins over it.
- `locale` decides how dates and numbers are written, not which day it is.

A daily bar gets the date that a calendar in `exchangeTimezone` shows at the bar's `time`. This leads to two correct setups:

| Your daily bars are stamped at            | `exchangeTimezone`   |
| ----------------------------------------- | -------------------- |
| Midnight UTC, as crypto exchanges do      | Leave it out         |
| Midnight in New York (04:00 or 05:00 UTC) | `"America/New_York"` |

If you combine midnight UTC with `"America/New_York"`, every bar shows the day before, because it is still evening in New York at that time.

## Loading state

`chart.status.kind` is `idle`, `loading`, `ready`, or `error`, and `statusChange` announces each change. The legend shows it for you. With a bare `Chart` and no legend, show it yourself.
