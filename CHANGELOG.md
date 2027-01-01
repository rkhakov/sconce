# Changelog

Svechka follows [semantic versioning](https://semver.org). Before 1.0, a minor version may change the API.

## 0.2.0

Changes that may need a change in your code:

- `svechka/vue` needs Vue 3.5.10. Its types never compiled with an older version.
- `stateChange` no longer fires while the user only pans. `drawingsChange` and `indicatorsChange` fire only when their own list changed, and no longer after each change of the symbol or the timeframe. An edit of a drawing no longer fires `panesChange`.
- `click` and `markerClick` also fire for a click on a drawing.
- `setVisibleRange`, `scrollTo`, `zoom`, and `setCrosshair` throw a `RangeError` for a number that is not finite. `drawings.add` and `drawings.update` throw for such a point, and `indicators.add` and `indicators.update` for a wrong `timeframe`. Before, the chart stopped working or its saved state could not be read.
- `moveHandle` of a drawing tool gets the `view` as its fourth argument. A tool that calls `moveHandle` of another tool has to pass it on.
- The `crosshair` event after `setCrosshair` has its price also while that price is out of view. Before, it was `null`.
- The state of `<svechka-chart>` is checked when it is set, and `null` no longer clears a state that was set before.

Saved work:

- A chart whose panes were dragged to their smallest height can be restored. Before, its state was refused and then replaced by an empty chart. States saved by 0.1.0 load again.
- `colors: { up: undefined }` and similar options no longer make a state invalid, which broke React StrictMode.
- A chart that comes back into the grid keeps the chart type, scale, and colors that its user chose. With `sync.symbol` or `sync.timeframe` it moves to the market of the active chart.

Data:

- Errors while a chart is created, such as bad bars in `data`, reach a listener that is added right afterwards.
- An empty `timezone` or an empty `timeframes` list from `resolveSymbol` counts as missing.
- A feed whose unsubscribe function throws is reported with `error` and no longer leaves old bars under a new symbol.
- Zooming out stops loading history once 10,000 bars are in view. Before, it went on without end, and the chart froze for seconds. A saved zoom that showed more than about 12,000 bars of a feed comes back at that limit.
- Prices get the decimals of live updates of the last bar.

Drawing:

- On a touch screen, two fingers zoom while a drawing is being placed, and the Text tool works after a slide. Before, later edits could be lost.
- The last point of a drawing is placed when the button is let go.
- A parallel channel keeps its height on stock charts and on a log scale.
- The text editor has the size and the place of its text, and shortcuts work after it closes. It also opens for a custom tool of one point whose `text` has a default.
- Shift straightens a line also with the magnet on.
- The chart no longer keeps panning after a Ctrl+click on a Mac.
- `chart.drawingView` converts between pixels and the points of drawings.

Indicators and painting:

- Volume and MACD on a longer timeframe no longer crash the legend.
- Ichimoku on a longer timeframe is shifted by the right number of bars on stock charts.
- A chart type or an overlay that throws while it paints no longer hides the axes and the other panes, and an infinite value of an indicator no longer hides the candles.
- A `line` plot shows a value between two gaps as a dot. Before, it was not painted.
- `setCrosshair` keeps its price when the scale moves.
- In percent and indexed mode the axis counts from the first visible bar also after it was dragged, and its numbers follow the locale.
- The last label of the time axis is no longer cut off.
- `screenshot()` leaves out the selection.

Interface:

- Undo and redo keys work on a Russian and other layouts that are not Latin.
- Shortcuts work on the toolbar buttons when the workspace is inside a dialog of the page.
- The focus of the chart is visible, and the legend keeps the focus on its buttons.
- A click between the parts of a search dialog no longer closes it.
- The drawing bar shows the `magnet` and `keepTool` that the host sets in `onChart`, and charts that are added to the grid get them too.
- The Russian indicator search finds names with ё when е was typed, and several Russian texts are clearer.
- There is one new text for your own translations: `Its charts could not be read: {reason}`.

Components:

- React: `onReady` runs after the current props are applied, also when Suspense or `<Activity>` brings a chart back.
- After an option was refused, the next change also applies what was changed together with it.
- Vue: `workspace.layout` works inside a `ref()`, and a feed with private fields inside a reactive object.
- `import "svechka/global"` sets `window.Svechka`.

## 0.1.0

First version.

- `Chart` with seven chart types, eleven indicators, eleven drawing tools, four price scales, undo, and saved state.
- `ChartLayout` with grids of up to nine synchronized charts.
- `Workspace` with toolbars, dialogs, and legends, in English and Russian.
- Components for React, Vue, and Svelte, and the `<svechka-chart>` element.
