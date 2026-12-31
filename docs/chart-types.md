# Chart types

```ts
chart.setOptions({ chartType: "baseline" });
chart.setChartTypeOptions("baseline", { fixed: true, price: 100 });
```

The options of each type are kept while another type is shown. At the start you can pass them as `chartTypeOptions: { line: { width: 3 } }`.

## Built-in types

| Type            | Name           | Options and defaults                                                      |
| --------------- | -------------- | ------------------------------------------------------------------------- |
| `candles`       | Candles        | `up` "up", `down` "down"                                                  |
| `hollowCandles` | Hollow candles | `up` "up", `down` "down"                                                  |
| `bars`          | Bars           | `up` "up", `down` "down"                                                  |
| `line`          | Line           | `color` "series1", `width` 2                                              |
| `area`          | Area           | `color` "series1", `width` 2                                              |
| `baseline`      | Baseline       | `up` "up", `down` "down", `width` 2, `level` 50, `fixed` false, `price` 0 |
| `heikinAshi`    | Heikin Ashi    | `up` "up", `down` "down"                                                  |

Hollow candles have two signals. The body is hollow when the bar closed above its open. The color compares the close with the close before.

The base of a baseline chart is `level` percent of the pane height, counted from the bottom. With `fixed` it is the price in `price`.

## Heikin Ashi

Heikin Ashi candles are averages, so their prices are not traded prices. Three things keep using the original bars:

- Indicators
- The line and the label of the last price
- `chart.bars`

`chart.displayedBars`, the legend, the `crosshair` event, and the magnet of the drawing tools use the averaged candles.

## Write a chart type

A chart type paints the visible bars on a canvas.

```ts
import { defineChartType, registerChartType } from "svechka";

registerChartType(
  defineChartType({
    type: "stepLine",
    name: "Step line",
    icon: '<path d="M3 17h5V9h6v5h4V6h3"/>',
    options: {
      width: { kind: "number", label: "Width", default: 2, min: 1, max: 8, step: 1 },
    },
    extent: "close",
    paint({ canvas, bars, from, to, barSpacing, theme, options, x, y }) {
      canvas.beginPath();
      for (let i = from; i <= to; i += 1) {
        const top = y(bars[i]!.close);
        canvas.lineTo(x(i) - barSpacing / 2, top);
        canvas.lineTo(x(i) + barSpacing / 2, top);
      }
      canvas.strokeStyle = theme.series1;
      canvas.lineWidth = options.width;
      canvas.stroke();
    },
  }),
);
```

- `from` and `to` are the first and the last visible bar. `x` takes a bar index and `y` a price. Both return CSS pixels.
- `barSpacing` falls below 1 when many bars share a pixel. They then overlap, and a painter that cares about every high and low has to merge them.
- `theme` has the resolved colors. If a type has color options, their values can be names such as `"up/50"`, which the canvas does not understand. Use `theme` for colors that should follow the page.
- `extent` decides what the price axis fits: `"close"` for closes, `"range"` for highs and lows.
- `transform` replaces the bars before they are painted, as Heikin Ashi does. It must return one bar for each bar it gets. Charts that merge or drop bars, such as Renko, are therefore not possible.
- If `paint` throws, the chart emits `error` once and paints the rest.

[examples/custom](../examples/custom) has a type that shades the area between highs, closes, and lows.
