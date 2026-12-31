# Drawings

## Draw from code

```ts
const id = chart.drawings.add({
  type: "trendLine",
  points: [
    { time: Date.UTC(2026, 0, 5), price: 100 },
    { time: Date.UTC(2026, 0, 9), price: 112 },
  ],
  style: { color: "down", dash: "dashed" },
});
chart.drawings.update(id, { style: { width: 3 }, locked: true });
chart.drawings.remove(id);
```

`chart.drawings.setTool("trendLine")` puts a tool in the user's hand, and `setTool(null)` takes it away. After one drawing the tool is put down, unless `chart.drawings.keepTool` is `true`.

`chart.drawings.magnet` snaps new anchors to the open, high, low, or close of a bar. `"weak"` does so within 14 pixels and `"strong"` always. In a `Workspace`, set `magnet` and `keepTool` in `onChart`. The drawing bar then shows them.

These drawings belong to the user, who can move and delete them. To show something that the user should not change, use a [marker or an overlay](#markers-and-overlays).

## Built-in tools

| Type             | Name             | Points | Style and defaults                                                                                                                                                     |
| ---------------- | ---------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `trendLine`      | Trend line       | 2      | `color` "accent", `width` 2, `dash` "solid"                                                                                                                            |
| `ray`            | Ray              | 2      | `color` "accent", `width` 2, `dash` "solid"                                                                                                                            |
| `extendedLine`   | Extended line    | 2      | `color` "accent", `width` 2, `dash` "solid"                                                                                                                            |
| `horizontalLine` | Horizontal line  | 1      | `color` "accent", `width` 2, `dash` "solid"                                                                                                                            |
| `verticalLine`   | Vertical line    | 1      | `color` "accent", `width` 2, `dash` "solid"                                                                                                                            |
| `channel`        | Parallel channel | 3      | `color` "accent", `width` 2, `dash` "solid", `fillOpacity` 0.12, `middle` true                                                                                         |
| `rectangle`      | Rectangle        | 2      | `color` "accent", `width` 1, `dash` "solid", `fillOpacity` 0.12, `extendRight` false                                                                                   |
| `fibRetracement` | Fib retracement  | 2      | `color` "accent", `width` 1, `dash` "solid", `levels` "0, 0.236, 0.382, 0.5, 0.618, 0.786, 1", `fillOpacity` 0.12, `extendRight` false, `reverse` false, `labels` true |
| `text`           | Text             | 1      | `text` "", `color` "text", `size` 14, `bold` false, `box` false, `boxColor` "border"                                                                                   |
| `arrow`          | Arrow            | 2      | `color` "accent", `width` 2, `dash` "solid", `text` ""                                                                                                                 |
| `measure`        | Measure          | 2      | `upColor` "up", `downColor` "down", `fillOpacity` 0.12                                                                                                                 |

## Anchors sit on bars

A point is a time and a price. The time is always the opening time of a bar, so an anchor cannot be placed between two bars. Past the newest bar the chart counts on in whole bars, and a line can end in the future.

When the user changes the timeframe, an anchor is shown on the bar that holds its time. A daily bar opens at midnight, when a stock has no hourly bars. Its anchor is then shown on the first bar of that day. The stored time stays the same until the user drags the anchor.

Svechka does not know trading hours. An anchor before the first loaded bar is placed by the average distance of the loaded bars, and exactly once its bar is loaded. An anchor in the future counts every hour or day, so on a market that closes at night or on weekends it moves closer when the real bars arrive.

A drawing belongs to one pane. If you remove an indicator, the drawings on its pane are no longer visible.

## Write a drawing tool

The [README](../README.md#your-own-drawing-tool) has a complete one, and [examples/custom](../examples/custom) has a pitchfork with three points. A definition has these parts:

- `type` is the id in saved states. Never change it.
- `icon` is the inside of a 24×24 SVG that is drawn with lines.
- `points` is the number of clicks that place it.
- `style` describes the settings, with the same fields as the parameters of an indicator.
- `shapes` returns what to paint. It gets the anchors as time and price, the same anchors in pixels, the style, and a `view` that converts between the two.

`shapes` runs with every frame and also while the user is still placing the drawing. Points that are not placed yet follow the pointer. If `shapes` throws, the chart emits `error` once and skips the drawing until it works again.

The interface gives some style names a meaning. `color`, `width`, and `dash` get buttons in the small toolbar over a selected drawing. A text field with the name `text` is typed directly on the chart: after a double click, and with a tool of one point right after it is placed. A number from 0 to 1 is shown as a slider in percent.

### Shapes

| Kind     | Fields                                                                                                     |
| -------- | ---------------------------------------------------------------------------------------------------------- |
| `path`   | `points`, `closed`, `stroke`, `width`, `dash`, `fill`, `fillOpacity`, `arrow` for a head on the last point |
| `circle` | `center`, `radius`, `stroke`, `width`, `fill`, `fillOpacity`                                               |
| `text`   | `text`, `at`, `color`, `size`, `bold`, `align`, `baseline`, `background`, `padding`                        |

The user selects a drawing by clicking on its shapes. Set `inert: true` on a shape that should not react.

### Handles

By default each anchor has a handle, and dragging it moves that anchor. `handles` and `moveHandle` change this. `moveHandle` also gets the `view`, for a tool that keeps a distance in pixels. The following tool marks a period. Its handles sit in the middle of the pane and move only the time:

```ts
import { defineDrawing, registerDrawing } from "svechka";

registerDrawing(
  defineDrawing({
    type: "period",
    name: "Period",
    icon: '<path d="M7 3v18M17 3v18M7 12h10"/>',
    points: 2,
    style: {
      color: { kind: "color", label: "Color", default: "series4" },
      fillOpacity: { kind: "number", label: "Opacity", default: 0.15, min: 0, max: 1, step: 0.01 },
    },
    shapes: ({ points: [a, b], style, view }) => [
      {
        kind: "path",
        points: [
          { x: a!.x, y: 0 },
          { x: b!.x, y: 0 },
          { x: b!.x, y: view.height },
          { x: a!.x, y: view.height },
        ],
        closed: true,
        fill: style.color,
        fillOpacity: style.fillOpacity,
      },
    ],
    handles: ({ points, view }) => points.map(({ x }) => ({ x, y: view.height / 2 })),
    moveHandle: (anchors, index, to) =>
      anchors.map((anchor, i) => (i === index ? { ...anchor, time: to.time } : anchor)),
  }),
);
```

## Markers and overlays

Both belong to your app. The user cannot edit them, and they are not saved.

A **marker** is a sign on a bar, such as an earnings date or a fill:

```ts
chart.setMarkers([
  {
    id: "q4",
    time: Date.UTC(2026, 0, 28),
    position: "above",
    shape: "circle",
    color: "series2",
    text: "Q4 results",
  },
]);
chart.on("markerClick", ({ id }) => console.log(id));
chart.scrollToMarker("q4");
```

`time` may be any moment within the bar. A moment between two bars, as on a weekend, counts for the bar before it. A marker before the first or after the last loaded bar is not shown. Markers on the same side of the same bar are stacked. With `position: "price"` the marker is at its `price`, and the price axis does not stretch to include it.

An **overlay** is a function that returns shapes, as a drawing tool does. It is painted over the candles of the main pane:

```ts
chart.setOverlay("target", (view) => {
  const y = view.y(120);
  return [
    {
      kind: "path",
      points: [
        { x: 0, y },
        { x: view.width, y },
      ],
      stroke: "accent",
      dash: "dashed",
    },
    { kind: "text", text: "Target", at: { x: 8, y: y - 2 }, baseline: "bottom", color: "accent" },
  ];
});
chart.setOverlay("target", null);
```
