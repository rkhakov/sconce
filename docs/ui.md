# The interface

`Workspace` puts toolbars, dialogs, and legends around one or more charts. It uses only the public API, so anything it does your code can do too.

```ts
import { Workspace } from "svechka/ui";

const workspace = new Workspace(container, {
  chart: { feed, symbol: "BTCUSDT", timeframe: "1h", indicators: ["volume"] },
});
const { layout } = workspace;
```

`workspace.layout` is a [`ChartLayout`](layouts.md), and `layout.active` is the chart that the toolbar acts on. `workspace.destroy()` removes everything.

## Options

`WorkspaceOptions` has all options of `ChartLayout` and these:

| Option       | Default   | Meaning                                                             |
| ------------ | --------- | ------------------------------------------------------------------- |
| `topBar`     | All items | The items of the top bar, in this order. `false` leaves the bar out |
| `drawingBar` | `true`    | The column of drawing tools                                         |
| `legend`     | `true`    | Prices and indicator values in the corner of each chart             |
| `timeframes` | See below | Timeframes on offer when the symbol does not list its own           |
| `messages`   | English   | Translations                                                        |

The items of the top bar are:

| Item         | What it does                                                    |
| ------------ | --------------------------------------------------------------- |
| `symbol`     | Opens the symbol search                                         |
| `timeframe`  | Switches the timeframe                                          |
| `chartType`  | Switches the chart type and opens its settings                  |
| `indicators` | Opens the list of indicators                                    |
| `scale`      | Linear, logarithmic, percent, or indexed scale, and a reset     |
| `history`    | Undo and redo                                                   |
| `layout`     | Chooses the grid, what the charts share, and maximizes a chart  |
| `state`      | Saves the charts to a file and opens such a file                |
| `screenshot` | Saves the active chart as a PNG                                 |
| `fullscreen` | Fills the screen. Missing where the browser does not allow that |

A journal page that always shows the same trade may need only this:

```ts
import { Workspace } from "svechka/ui";

new Workspace(container, {
  topBar: ["chartType", "indicators", "history"],
  chart: { symbol: "ACME", timeframe: "5m", data: bars },
});
```

The timeframes on offer come from the feed's `resolveSymbol`. If it lists none, they come from the `timeframes` option. If you leave that out as well, the interface offers a list from one minute to one month when there is a feed, and only the current timeframe when there is none.

When the workspace is 560 pixels wide or less, the drawing tools move to a strip under the chart.

## Translations

The interface is in English. Russian is included:

```ts
import { ru, Workspace } from "svechka/ui";

new Workspace(container, {
  messages: ru,
  chart: { feed, symbol: "BTCUSDT", timeframe: "1h", locale: "ru" },
});
```

`messages` translates the interface. `locale` formats dates and numbers. Set both.

A translation is an object that maps English texts to yours. A text without an entry stays in English. Labels of your own indicators, drawing tools, and chart types are looked up in the same object:

```ts
import { ru, type Messages } from "svechka/ui";

const messages: Messages = {
  ...ru,
  "Rate of Change": "Скорость изменения",
  Zero: "Ноль",
};
```

To write another language, start from the keys of `ru`. Parts such as `{name}` in a key are filled in, so keep them in the translation.

## Mouse, touch, and keyboard

These work in every chart, with or without a `Workspace`.

| Input                                | Effect                                                     |
| ------------------------------------ | ---------------------------------------------------------- |
| Drag the plot                        | Move in time, and in price once the price axis was dragged |
| Wheel, or pinch                      | Zoom, also between the clicks that place a drawing         |
| Drag the price axis or the time axis | Zoom that axis                                             |
| Double-click the price axis          | Fit prices to the view again                               |
| Double-click the time axis           | Reset the zoom and go to the newest bar                    |
| Drag the line between two panes      | Change their heights                                       |
| Press and hold with a finger         | Show the crosshair and move it                             |
| Shift while drawing a line           | Keep it to steps of 45 degrees, without the magnet         |
| Ctrl or Cmd while drawing            | Switch the magnet on, or off if it is on                   |
| Arrow left, arrow right              | Move by one bar, or by ten with Shift                      |
| Arrow up, arrow down, `+`, `-`       | Zoom                                                       |
| Home, End                            | Go to the first or the newest bar                          |
| Ctrl or Cmd with Z                   | Undo. Add Shift to redo                                    |
| Delete, Backspace                    | Remove the selected drawing                                |
| Escape                               | Put down the tool, or deselect the drawing                 |

In a page that scrolls, set `wheelZoom: false`. The wheel then scrolls the page, and Ctrl with the wheel still zooms.

## Add the legend to a bare chart

`attachLegend` shows prices, indicator values, and the loading state on a `Chart` without the rest of the interface. It returns the function that removes the legend.

```ts
import { Chart } from "svechka";
import { attachLegend } from "svechka/ui";

const chart = new Chart(container, { feed, symbol: "BTCUSDT", timeframe: "1h" });
const removeLegend = attachLegend(chart);
```

## Build your own toolbar

`Chart` has a method for each control and an event for each change. The registries list what there is to choose from.

```ts
import { Chart, chartTypeRegistry, drawingRegistry } from "svechka";

const chart = new Chart(container, { feed, symbol: "BTCUSDT", timeframe: "1h" });

const types = document.createElement("select");
types.append(...chartTypeRegistry.list().map(({ type, name }) => new Option(name, type)));
types.onchange = () => chart.setOptions({ chartType: types.value });

const tools = document.createElement("select");
tools.append(new Option("Pointer", ""));
// Typing on the chart is a part of `Workspace`.
const drawn = drawingRegistry.list().filter(({ type }) => type !== "text");
tools.append(...drawn.map(({ type, name }) => new Option(name, type)));
tools.onchange = () => chart.drawings.setTool(tools.value || null);

const undo = document.createElement("button");
undo.textContent = "Undo";
undo.onclick = () => chart.history.undo();

const refresh = () => {
  types.value = chart.settings.chartType;
  tools.value = chart.drawings.tool ?? "";
  undo.disabled = !chart.history.canUndo;
};
chart.on("stateChange", refresh);
chart.on("selectionChange", refresh);
refresh();
```

Read the state of your controls from the chart, as `refresh` does. The user can also change the chart with the keyboard, and a drawing tool is put down after one drawing.

[examples/headless](../examples/headless) is a complete page.

## Place your own HTML on a chart

Append elements to `chart.element`, which is positioned. To keep an element next to a bar, move it from an overlay. An overlay runs whenever the chart is painted, and it may return no shapes.

```ts
const note = document.createElement("div");
note.textContent = "Newest bar";
note.style.cssText = "position: absolute; inset: 0 auto auto 0; pointer-events: none";
chart.element.append(note);

chart.setOverlay("note", (view) => {
  const bar = view.bars.at(-1);
  if (bar) note.style.translate = `${view.x(bar.time)}px ${view.y(bar.high) - 24}px`;
  return [];
});
```
