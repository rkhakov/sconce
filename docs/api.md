# API reference

This page lists every public name. The guides explain how to use them. The same descriptions are in the TypeScript types, so your editor shows them as well.

| Import            | What it has                                           |
| ----------------- | ----------------------------------------------------- |
| `svechka`         | `Chart`, `ChartLayout`, plugins, state, and all types |
| `svechka/ui`      | `Workspace`, the legend, and translations             |
| `svechka/react`   | React components                                      |
| `svechka/vue`     | Vue components                                        |
| `svechka/svelte`  | Svelte components                                     |
| `svechka/element` | The `<svechka-chart>` element                         |
| `svechka/global`  | One script that puts everything on `window.Svechka`   |

All times are UTC milliseconds. All sizes are CSS pixels. `on(event, listener)` returns the function that stops listening. Listeners run at once, in the order in which they were added.

## `svechka`: the chart

### `Chart`

`new Chart(container, options?)` creates a chart that fills `container`. The options are [`ChartOptions`](#chartoptions).

Market and data:

| Member                             | Description                                                                       |
| ---------------------------------- | --------------------------------------------------------------------------------- |
| `symbol`, `timeframe`              | The current market                                                                |
| `symbolInfo`                       | What the feed said about the symbol, or `null`                                    |
| `feed`                             | The current datafeed, or `null`                                                   |
| `status`                           | A [`MarketStatus`](#marketstatus)                                                 |
| `bars`                             | The bars as the feed or your code gave them                                       |
| `displayedBars`                    | The bars as painted. Heikin Ashi changes them                                     |
| `setMarket({ symbol, timeframe })` | Switches one or both. Without a feed the chart is emptied and waits for `setData` |
| `setFeed(feed)`                    | Replaces the feed and loads again. `null` hands the data over to your code        |
| `reload()`                         | Asks the feed for everything again. Without a feed it empties the chart           |
| `setData(bars)`                    | Replaces all bars. A feed then stops until `reload()` or `setMarket()`            |
| `updateBar(bar)`                   | Replaces the bar with the same time, or appends a later one                       |

Settings:

| Member                               | Description                                                    |
| ------------------------------------ | -------------------------------------------------------------- |
| `settings`                           | The current [`ChartSettings`](#chartsettings)                  |
| `setOptions(patch)`                  | Changes settings. Throws for an unknown chart type             |
| `getChartTypeOptions(type)`          | Options of a chart type, with defaults filled in               |
| `setChartTypeOptions(type, options)` | Changes options of a chart type, also of one that is not shown |
| `theme`                              | The resolved [`Theme`](#theme)                                 |
| `refreshTheme()`                     | Reads the CSS variables again                                  |
| `formatPrice(price)`                 | Formats a price as the price axis does                         |

View:

| Member                   | Description                                                                                                                                                                                              |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getVisibleRange()`      | A [`TimeRange`](#timerange), or `null` without data                                                                                                                                                      |
| `setVisibleRange(range)` | Shows a range, also after a change of size, until something else moves the view. Waits for the data, and loads older bars from a feed until it has `from`. It does not when more than 50,000 are missing |
| `scrollTo(time, align?)` | Brings a time to the `"center"`, which is the default, or to the `"right"` edge                                                                                                                          |
| `scrollToEnd()`          | Shows the newest bars at the current zoom                                                                                                                                                                |
| `fit()`                  | Shows all bars                                                                                                                                                                                           |
| `zoom(factor)`           | Zooms around the middle. A factor above 1 zooms in                                                                                                                                                       |
| `resetPriceScale()`      | Fits the main price axis to the visible bars again                                                                                                                                                       |
| `panes`                  | A list of [`PaneLayout`](#panelayout)                                                                                                                                                                    |
| `paneView(id?)`          | A [`PaneView`](#paneview) of the main pane or of an indicator's pane, or `null`                                                                                                                          |
| `drawingView(id?)`       | The same, but with times placed as the points of [drawings](drawings.md#anchors-sit-on-bars) are                                                                                                         |
| `setCrosshair(position)` | Shows the crosshair at `{ time, price? }`. The line stays at that price and is left out while the price is out of view. `null` hides it                                                                  |

`setVisibleRange`, `scrollTo`, `zoom`, and `setCrosshair` throw a `RangeError` for a number that is not finite, such as the `Date.parse` of a missing date.

Drawings, indicators, and content of your own:

| Member                    | Description                                                                 |
| ------------------------- | --------------------------------------------------------------------------- |
| `indicators`              | The [`IndicatorManager`](#indicatormanager)                                 |
| `drawings`                | The [`DrawingManager`](#drawingmanager)                                     |
| `history`                 | `undo()`, `redo()`, `canUndo`, `canRedo`, `begin()`, `commit()`, `cancel()` |
| `setMarkers(markers)`     | Replaces all [markers](#marker)                                             |
| `scrollToMarker(id)`      | Centers the bar of a marker                                                 |
| `setOverlay(id, overlay)` | Adds or replaces an [`Overlay`](#overlay). `null` removes it                |

State and life:

| Member                | Description                                                                         |
| --------------------- | ----------------------------------------------------------------------------------- |
| `getState()`          | A [`ChartState`](#chartstate)                                                       |
| `setState(state)`     | Restores a state. Throws [`StateError`](#stateerror) when it is not valid           |
| `on(event, listener)` | Listens to one of the [`ChartEvents`](#chartevents)                                 |
| `element`             | The root element. Append your own HTML here                                         |
| `screenshot()`        | A new canvas with the picture, without the crosshair, the selection, and the legend |
| `flush()`             | Paints now instead of in the next frame                                             |
| `destroy()`           | Removes the chart and stops the feed                                                |

### `ChartOptions`

These, and everything in [`ChartSettings`](#chartsettings):

| Option             | Type                                               | Default    | Description                                       |
| ------------------ | -------------------------------------------------- | ---------- | ------------------------------------------------- |
| `symbol`           | `string`                                           | `""`       | The symbol to show                                |
| `timeframe`        | [`Timeframe`](#timeframe)                          | `"1d"`     | The timeframe to show                             |
| `feed`             | [`Datafeed`](#datafeed)                            | none       | Loads and updates bars                            |
| `data`             | list of [`BarInput`](#barinput)                    | none       | Bars from your code. Ignored when there is a feed |
| `indicators`       | list of types or [`IndicatorInit`](#indicatorinit) | none       | For a market that has no saved indicators yet     |
| `chartTypeOptions` | options by chart type                              | `{}`       | For example `{ line: { width: 3 } }`              |
| `drawingScope`     | [`Scope`](#scope)                                  | `"symbol"` | What a set of drawings belongs to                 |
| `indicatorScope`   | [`Scope`](#scope)                                  | `"chart"`  | What a set of indicators belongs to               |
| `markers`          | list of [`Marker`](#marker)                        | none       | Signs on bars                                     |
| `overlays`         | [`Overlay`](#overlay) by id                        | none       | Shapes painted over the candles                   |
| `state`            | [`ChartState`](#chartstate)                        | none       | A saved state. Wins over the options it covers    |

### `ChartSettings`

`setOptions` changes these at any time.

| Setting            | Type                                    | Default       | Description                                                            |
| ------------------ | --------------------------------------- | ------------- | ---------------------------------------------------------------------- |
| `chartType`        | `string`                                | `"candles"`   | The id of a [chart type](chart-types.md)                               |
| `scaleMode`        | [`ScaleMode`](#scalemode)               | `"linear"`    | The main price axis                                                    |
| `theme`            | `"auto"`, `"light"`, or `"dark"`        | `"auto"`      | `"auto"` follows the CSS `color-scheme`                                |
| `colors`           | part of [`ThemeColors`](#themecolors)   | `{}`          | Colors of this chart only. Saved with the state                        |
| `timezone`         | IANA zone                               | the browser's | The time axis of intraday bars                                         |
| `exchangeTimezone` | IANA zone                               | `"UTC"`       | The zone that dates daily bars and restarts VWAP. The feed's zone wins |
| `locale`           | BCP 47 tag                              | the browser's | Dates and numbers                                                      |
| `priceFormat`      | [`PriceFormat`](#priceformat) or `null` | `null`        | Decimals and price step. `null` takes the feed's, or measures the bars |
| `formatPrice`      | `(price) => string`, or `null`          | `null`        | Replaces price text, for a currency or a mask                          |
| `crosshair`        | [`CrosshairMode`](#crosshairmode)       | `"normal"`    | `"magnet"` keeps it on the close, `"hidden"` turns it off              |
| `grid`             | `boolean`                               | `true`        | Grid lines                                                             |
| `lastPriceLine`    | `boolean`                               | `true`        | The dotted line at the last price                                      |
| `wheelZoom`        | `boolean`                               | `true`        | Whether the wheel zooms without Ctrl                                   |

### `ChartEvents`

| Event              | Payload                                       | When                                                                                                                                                |
| ------------------ | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `crosshair`        | [`CrosshairEvent`](#crosshairevent) or `null` | The crosshair moved, or left the chart                                                                                                              |
| `rangeChange`      | [`TimeRange`](#timerange)                     | Another part of time is visible                                                                                                                     |
| `marketChange`     | `{ symbol, timeframe }`                       | The symbol or timeframe changed                                                                                                                     |
| `symbolInfoChange` | [`SymbolInfo`](#symbolinfo)                   | The feed described the symbol                                                                                                                       |
| `statusChange`     | [`MarketStatus`](#marketstatus)               | Loading started, ended, or failed                                                                                                                   |
| `barsChange`       | list of [`Bar`](#bar)                         | Bars were loaded, replaced, or updated. Fast live updates are merged when recomputing is slow                                                       |
| `indicatorsChange` | list of [`IndicatorState`](#indicatorstate)   | Indicators were added, changed, or removed                                                                                                          |
| `drawingsChange`   | list of [`Drawing`](#drawing)                 | Drawings were added, changed, or removed                                                                                                            |
| `selectionChange`  | [`DrawingSelection`](#drawingselection)       | Another drawing is selected, or another tool is in hand                                                                                             |
| `settingsChange`   | [`ChartSettings`](#chartsettings)             | A setting, an option of a chart type, or a theme color changed                                                                                      |
| `panesChange`      | list of [`PaneLayout`](#panelayout)           | Panes were added, removed, or resized                                                                                                               |
| `stateChange`      | `null`                                        | `getState()` would return something new. Fires often during a drag. A zoom by `zoom`, `fit`, or `setVisibleRange` is announced with the next change |
| `click`            | [`CrosshairEvent`](#crosshairevent)           | The plot was clicked, also on a drawing or a marker                                                                                                 |
| `doubleClick`      | `{ drawing }`                                 | The plot was double-clicked. `drawing` is the id of the drawing there, or `null`                                                                    |
| `markerClick`      | `{ id }`                                      | A marker was clicked                                                                                                                                |
| `error`            | `Error`                                       | A feed, a plugin, or an overlay failed. The chart goes on. Errors from inside the constructor arrive right after it                                 |
| `destroy`          | `null`                                        | The chart is gone                                                                                                                                   |

### `CrosshairEvent`

- `time` is the opening time of the bar under the crosshair. Past the ends of the data it continues in whole bars.
- `bar` is that bar as painted, or `null` past the ends of the data.
- `price` is `null` when the crosshair was set by time only.
- `pane` is `"main"`, the id of an indicator, or `null`.

### `PaneLayout`

`id` is `"main"` or the id of an indicator. `top` and `height` are pixels inside `chart.element`.

### `MarketStatus`

`{ kind: "idle" }`, `{ kind: "loading" }`, `{ kind: "ready" }`, or `{ kind: "error", error }`.

### `Overlay`

`(view: PaneView) => readonly Shape[]`. It runs with every frame of the main pane. See [`PaneView`](#paneview) and [`Shape`](#shape).

### `Marker`

| Field      | Description                                                       |
| ---------- | ----------------------------------------------------------------- |
| `id`       | Reported by `markerClick`, accepted by `scrollToMarker`           |
| `time`     | Any time inside the bar                                           |
| `position` | `"above"`, `"below"`, or `"price"`                                |
| `price`    | Where `position: "price"` puts it. Default: the close             |
| `shape`    | `"arrowUp"`, `"arrowDown"`, `"circle"`, or `"square"`             |
| `color`    | A CSS color or a [color name](theming.md#color-names-in-settings) |
| `text`     | Optional label                                                    |

## `svechka`: data

### `Datafeed`

| Method                                     | Description                                                                  |
| ------------------------------------------ | ---------------------------------------------------------------------------- |
| `getBars(request)`                         | Takes a [`BarsRequest`](#barsrequest), resolves to a [`BarsPage`](#barspage) |
| `subscribe?({ symbol, timeframe }, onBar)` | Sends live bars to `onBar`. Returns the function that stops it               |
| `resolveSymbol?(symbol)`                   | Resolves to a [`SymbolInfo`](#symbolinfo)                                    |
| `searchSymbols?(query)`                    | Resolves to a list of [`SymbolInfo`](#symbolinfo)                            |

### `BarsRequest`

`symbol`, `timeframe`, `before`, `limit`, and `signal`. `before` is absent in the first request. See [Load data](datafeed.md#getbars).

### `BarsPage`

`bars`, in ascending order, and `hasMore`, which is `false` when nothing older exists.

### `Bar`

`time`, `open`, `high`, `low`, `close`, and `volume`, all numbers.

### `BarInput`

A [`Bar`](#bar) whose `volume` is optional.

### `SymbolInfo`

`symbol`, and the optional `name`, `exchange`, `type`, `timezone`, `priceFormat`, and `timeframes`. See [Load data](datafeed.md#resolvesymbol).

### `PriceFormat`

`precision` is the number of decimals. `minMove` is the smallest price step.

### `Timeframe`

A whole number and a `TimeframeUnit`: `s`, `m`, `h`, `d`, `w`, or `M`. For example `"15m"`.

### `TimeRange`

`from` and `to`, both included.

### `resample`

`resample(bars, timeframe, zone)` merges ascending bars into a longer timeframe. Days, weeks, and months begin at midnight in `zone`, and weeks on Monday.

### `timeframeMs`

`timeframeMs(timeframe)` returns the length in milliseconds. A month counts as 30 days.

### `ScaleMode`

`"linear"`, `"log"`, `"percent"`, or `"indexed"`. The last two show the change from the first visible bar, starting at 0% or at 100.

### `CrosshairMode`

`"normal"`, `"magnet"`, or `"hidden"`.

### `MagnetMode`

`"off"`, `"weak"`, or `"strong"`.

### `Anchor`

A point in data terms: `time` and `price`.

### `Point`

A point in pixels: `x` and `y`.

## `svechka`: indicators

### `IndicatorManager`

`chart.indicators`.

| Member              | Description                                                                                                              |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `list`              | A list of [`IndicatorState`](#indicatorstate), in drawing order                                                          |
| `get(id)`           | One indicator, or `undefined`                                                                                            |
| `add(init)`         | Takes a type or an [`IndicatorInit`](#indicatorinit). Returns the id. Throws for an unknown type or a wrong timeframe    |
| `update(id, patch)` | Changes an indicator. `params` and `styles` are merged with the current ones. Throws for a wrong timeframe               |
| `remove(id)`        | Removes an indicator                                                                                                     |
| `move(id, index)`   | Moves an indicator, and its pane, to another place in `list`                                                             |
| `computed()`        | The indicators with their values: `state`, `definition`, `params`, `plots`, and `outputs`, which holds arrays by plot id |

### `IndicatorState`

| Field       | Description                                 |
| ----------- | ------------------------------------------- |
| `id`        | Unique in the chart                         |
| `type`      | The type of its definition                  |
| `params`    | Values of the parameters                    |
| `styles`    | [`PlotStyle`](#plotstyle) by plot id        |
| `visible`   | Whether it is drawn                         |
| `pane`      | `"main"` or `"own"`                         |
| `timeframe` | A longer timeframe to compute on, or `null` |

### `IndicatorInit`

`type`, and any other field of [`IndicatorState`](#indicatorstate). Missing fields get defaults.

### `PlotStyle`

`color`, `colors`, `width`, `dash`, and `hidden`, all optional. `colors` is for histograms and fills. The other plots take `color`.

### `defineIndicator`

`defineIndicator(definition)` returns the definition and derives the types of its parameters.

### `ComputedIndicator`, `plotValue`

`computed()` returns a list of `ComputedIndicator`: `state`, `definition`, `params`, `plots`, and `outputs`. `plotValue(indicator, plot, index)` is the value that a plot draws at a bar, or `NaN`. It takes the plot's `offset` into account, so use it for a legend of your own.

### `registerIndicator`

`registerIndicator(definition)` makes an indicator available to every chart on the page. A second definition with the same `type` replaces the first.

### `indicatorRegistry`

`get(type)`, `list()`, and `register(definition)`.

### `IndicatorDefinition`

| Field                            | Description                                                                                               |
| -------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `type`                           | The id in saved states                                                                                    |
| `name`, `shortName`              | For the dialog and for the legend                                                                         |
| `placement`                      | `"overlay"` or `"pane"`                                                                                   |
| `params`                         | [Fields](#fields)                                                                                         |
| `plots`                          | A list of [`Plot`](#plot), or a function of the parameters that returns one                               |
| `compute(bars, params, context)` | Returns a [`PlotOutput`](#plotoutput) by plot id. `context` is an [`IndicatorContext`](#indicatorcontext) |
| `range`                          | Fixed `{ min, max }` of the pane                                                                          |
| `ownScale`                       | For an overlay with its own scale: the share of the pane it takes                                         |
| `precision`                      | Decimals of the values                                                                                    |
| `compact`                        | Write 1.2M instead of 1,200,000                                                                           |

### `IndicatorContext`

`timezone` is the zone in which days begin. `timeframe` is the timeframe of the bars passed to `compute`.

### `Plot`

A `line`, `histogram`, `dots`, `fill`, or `level`, told apart by `kind`. Each has an `id`, a `label`, and an optional `offset` in bars. The other fields are in [Indicators](indicators.md#plots).

### `PlotOutput`

[`Values`](#values) or [`ColoredValues`](#coloredvalues).

### `Values`

An array of numbers, or a typed array, with one value per bar. `NaN` leaves a gap.

### `ColoredValues`

`values`, and `colors` with an index into the plot's `colors` for each bar.

### `sourceField`, `sourceValues`

`sourceField(source?)` is the "Source" setting, `"close"` by default. `sourceValues(bars, source)` returns that price of every bar.

### `sma`, `ema`, `rma`, `stdev`, `highest`, `lowest`

`(values, length) => Float64Array`: simple, exponential, and Wilder's moving average, population standard deviation, and the extremes of the last `length` values.

### `trueRange`, `gaps`

`trueRange(bars)` returns the true range of every bar. `gaps(size)` returns `size` times `NaN`.

## `svechka`: drawings

### `DrawingManager`

`chart.drawings`.

| Member              | Description                                                                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `list`              | A list of [`Drawing`](#drawing), from back to front                                                                                        |
| `get(id)`           | One drawing, or `undefined`                                                                                                                |
| `add(init)`         | Takes a [`DrawingInit`](#drawinginit). Returns the id. Throws for an unknown type, a wrong number of points, or a point that is not finite |
| `update(id, patch)` | Changes a drawing. `style` is merged with the current one. Throws for a point that is not finite                                           |
| `updateAll(patch)`  | Locks, unlocks, hides, or shows all drawings in one undo step                                                                              |
| `remove(id)`        | Removes a drawing                                                                                                                          |
| `removeAll()`       | Removes all drawings of the current scope                                                                                                  |
| `reorder(id, to)`   | Moves a drawing to the `"front"` or the `"back"`                                                                                           |
| `selected`          | The id of the selected drawing, or `null`                                                                                                  |
| `select(id)`        | Selects a drawing. `null` deselects                                                                                                        |
| `tool`              | The type of the tool in hand, or `null`                                                                                                    |
| `setTool(type)`     | Puts a tool in hand. `null` puts it down                                                                                                   |
| `magnet`            | A [`MagnetMode`](#magnetmode)                                                                                                              |
| `keepTool`          | Whether the tool stays in hand after a drawing                                                                                             |

### `Drawing`

`id`, `type`, `pane`, `points` as a list of [`Anchor`](#anchor), `style`, `locked`, and `hidden`. `pane` is `"main"` or the id of an indicator.

### `DrawingInit`

`type`, `points`, and any other field of [`Drawing`](#drawing). Missing fields get defaults.

### `DrawingSelection`

`selected` and `tool`, each an id or type, or `null`.

### `defineDrawing`

`defineDrawing(definition)` returns the definition and derives the types of its style.

### `registerDrawing`

`registerDrawing(definition)` makes a tool available to every chart on the page.

### `drawingRegistry`

`get(type)`, `list()`, and `register(definition)`.

### `DrawingDefinition`

| Field                                   | Description                                                                                                        |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `type`                                  | The id in saved states                                                                                             |
| `name`, `icon`                          | For the drawing bar. The icon is the inside of a 24×24 SVG                                                         |
| `points`                                | How many clicks place it                                                                                           |
| `style`                                 | [Fields](#fields)                                                                                                  |
| `shapes(context)`                       | Returns a list of [`Shape`](#shape) for a [`DrawingContext`](#drawingcontext)                                      |
| `handles?(context)`                     | Positions of the handles in pixels. Default: one on each anchor                                                    |
| `moveHandle?(anchors, index, to, view)` | The anchors after a handle was dragged to `to`. `view` is a [`PaneView`](#paneview). Default: replaces that anchor |

### `DrawingContext`

`anchors` as time and price, `points` as the same anchors in pixels, `style`, and `view`, which is a [`PaneView`](#paneview).

### `PaneView`

| Member               | Description                                                              |
| -------------------- | ------------------------------------------------------------------------ |
| `width`, `height`    | The size of the pane without the axis                                    |
| `bars`               | The bars as painted                                                      |
| `timeframe`          | The timeframe of the chart                                               |
| `theme`              | The resolved [`Theme`](#theme)                                           |
| `locale`             | The locale of the chart                                                  |
| `x(time)`            | The center of the bar that holds a time. Works past the ends of the data |
| `y(price)`           | The height of a price in the pane                                        |
| `timeAt(x)`          | The opening time of the bar at a pixel                                   |
| `priceAt(y)`         | The price at a pixel                                                     |
| `indexOf(time)`      | The index of the bar that holds a time. Negative before the first bar    |
| `formatPrice(price)` | Formats a value as the axis of the pane does                             |

In the `view` of a drawing tool, a time at which the market was closed counts for the next bar, as [anchors](drawings.md#anchors-sit-on-bars) do. Elsewhere it counts for the bar before.

### `Shape`

A [`PathShape`](#pathshape), [`CircleShape`](#circleshape), or [`TextShape`](#textshape), told apart by `kind`. Colors are CSS colors or [color names](theming.md#color-names-in-settings).

### `PathShape`

`kind: "path"`, `points`, and the optional `closed`, `stroke`, `width`, `dash`, `fill`, `fillOpacity`, `arrow` for a head on the last point, and `inert` for a shape that cannot be clicked. `dash` is a `Dash`: `"solid"`, `"dashed"`, or `"dotted"`.

### `CircleShape`

`kind: "circle"`, `center`, `radius`, and the optional `stroke`, `width`, `fill`, `fillOpacity`, and `inert`.

### `TextShape`

`kind: "text"`, `text` with lines split at `\n`, `at`, `color`, and the optional `size`, `bold`, `align`, `baseline`, `background`, `padding`, and `inert`. `align` is `"left"`, `"center"`, or `"right"`. `baseline` is `"top"`, `"middle"`, or `"bottom"`. Together they say which point of the text is at `at`.

## `svechka`: chart types

### `defineChartType`, `registerChartType`, `chartTypeRegistry`

They work like their counterparts for indicators.

### `ChartTypeDefinition`

| Field              | Description                                                            |
| ------------------ | ---------------------------------------------------------------------- |
| `type`             | The id in saved states                                                 |
| `name`, `icon`     | For the menu                                                           |
| `options`          | [Fields](#fields)                                                      |
| `extent`           | Whether the axis fits the `"close"` or the whole `"range"` of the bars |
| `transform?(bars)` | Replaces the bars before they are painted. Must return one bar per bar |
| `paint(view)`      | Paints the visible bars of a [`SeriesView`](#seriesview)               |

### `SeriesView`

| Member            | Description                                                |
| ----------------- | ---------------------------------------------------------- |
| `canvas`          | The 2D context, clipped to the pane                        |
| `bars`            | All bars, after `transform`                                |
| `from`, `to`      | The first and the last visible index                       |
| `barSpacing`      | The distance between bars. Below 1 when many share a pixel |
| `width`, `height` | The size of the pane                                       |
| `pixelRatio`      | Device pixels per CSS pixel                                |
| `theme`           | The resolved [`Theme`](#theme)                             |
| `options`         | The user's options, with defaults filled in                |
| `x(index)`        | The center of a bar                                        |
| `y(price)`        | The height of a price                                      |

## `svechka`: settings and theme

### `Fields`

An object of `Field`s by name. A `Field` has a `kind`, a `label`, and a `default`.

| `kind`      | Value     | More fields                                                       |
| ----------- | --------- | ----------------------------------------------------------------- |
| `"number"`  | `number`  | `min`, `max`, `step`. A step of 1 means whole numbers             |
| `"boolean"` | `boolean` |                                                                   |
| `"select"`  | `string`  | `options`, a list of `{ value, label }`                           |
| `"color"`   | `string`  | A CSS color or a [color name](theming.md#color-names-in-settings) |
| `"text"`    | `string`  |                                                                   |

`FieldValue` is a number, a string, or a boolean. `FieldValues<F>` is the type of the values of the fields `F`.

### `ThemeColors`

`background`, `panel`, `text`, `muted`, `grid`, `border`, `crosshair`, `label`, `labelText`, `up`, `down`, `accent`, `series1`, `series2`, `series3`, `series4`, `series5`, `series6`, `series7`, and `series8`. [Theming](theming.md#variables) says what each one colors.

### `resolveColor`

`resolveColor(theme, color)` turns a token such as `"up"`, or `"up/50"` for half opacity, into a color that a canvas accepts. Other colors are returned as they are. Use it in the `paint` function of a chart type.

### `Theme`

[`ThemeColors`](#themecolors) and `font`.

## `svechka`: layouts

### `ChartLayout`

`new ChartLayout(container, options?)`. The options are [`LayoutOptions`](#layoutoptions).

| Member                | Description                                                               |
| --------------------- | ------------------------------------------------------------------------- |
| `element`             | The root element                                                          |
| `charts`              | The charts on screen, in reading order                                    |
| `active`              | The chart that was clicked last                                           |
| `setActive(target)`   | Takes an index or a chart                                                 |
| `layout`              | The current [`LayoutId`](#layoutid)                                       |
| `setLayout(id)`       | Changes the grid. Charts that do not fit are remembered                   |
| `maximized`           | Whether the active chart covers the others                                |
| `maximize(target)`    | Takes an index, a chart, or `null` to show all charts                     |
| `sync`                | The current [`SyncOptions`](#syncoptions)                                 |
| `setSync(patch)`      | Changes what the charts share                                             |
| `getState()`          | A [`LayoutState`](#layoutstate)                                           |
| `setState(state)`     | Restores a state. Throws [`StateError`](#stateerror) when it is not valid |
| `on(event, listener)` | Listens to one of the [`LayoutEvents`](#layoutevents)                     |
| `destroy()`           | Removes the layout and its charts                                         |

### `LayoutOptions`

| Option    | Default | Description                                                                     |
| --------- | ------- | ------------------------------------------------------------------------------- |
| `layout`  | `"1"`   | The grid                                                                        |
| `sync`    | all off | Part of [`SyncOptions`](#syncoptions)                                           |
| `chart`   | none    | [`ChartOptions`](#chartoptions) for every chart                                 |
| `charts`  | none    | More options for each chart, in reading order. They win over `chart`            |
| `onChart` | none    | Runs for each new chart. The function it returns runs when that chart goes away |
| `state`   | none    | A [`LayoutState`](#layoutstate). Wins over `layout`, `sync`, and `charts`       |

### `SyncOptions`

`crosshair`, `time`, `symbol`, and `timeframe`, all booleans.

### `LayoutEvents`

| Event          | Payload        | When                                             |
| -------------- | -------------- | ------------------------------------------------ |
| `activeChange` | the chart      | Another chart became active                      |
| `chartsChange` | list of charts | Charts were added or removed                     |
| `layoutChange` | `null`         | The grid, the maximized chart, or `sync` changed |
| `stateChange`  | `null`         | `getState()` would return something new          |
| `destroy`      | `null`         | The layout is gone                               |

### `LayoutId`

`"1"`, `"2h"`, `"2v"`, `"3h"`, `"3v"`, `"3l"`, `"3t"`, `"4"`, `"6"`, `"8"`, or `"9"`. See [the grids](layouts.md#grids).

### `LAYOUTS`, `LAYOUT_IDS`

`LAYOUTS` has the rows of each grid, with one letter per chart. `LAYOUT_IDS` lists the ids.

## `svechka`: state

### `persist`

`persist(target, store, options?)` restores the saved state and then saves after every change. It resolves after restoring, to a function that saves what is pending and stops. `target` is a `Chart` or a `ChartLayout`.

### `PersistOptions`

`delay` is the number of milliseconds without changes before a save, 500 by default. `onError(error)` receives failures of `load` and `save`. The default writes them to the console.

### `StateStore`

`load()` returns the saved state or `null`. `save(state)` stores one. Both may return a promise.

### `Stateful`

What `persist` needs of its target: `getState()`, `setState(state)`, and `on(event, listener)` for `stateChange` and `destroy`.

### `localStorageStore`

`localStorageStore(key)` is a `StateStore` in the browser's `localStorage`.

### `ChartState`

| Field                           | Description                                               |
| ------------------------------- | --------------------------------------------------------- |
| `version`                       | Always 1                                                  |
| `symbol`, `timeframe`           | The market                                                |
| `chartType`, `chartTypeOptions` | The chart type, and changed options by type               |
| `scaleMode`, `colors`           | As in [`ChartSettings`](#chartsettings)                   |
| `barSpacing`                    | The zoom, in pixels per bar                               |
| `paneWeights`                   | Relative pane heights, by pane id                         |
| `indicators`, `drawings`        | Lists by scope key: `""`, `"BTCUSDT"`, or `"BTCUSDT\|1h"` |

### `LayoutState`

`version`, `layout`, `active` as an index, `maximized`, `sync`, and `charts` as a list of [`ChartState`](#chartstate). `charts` may be longer than the grid.

### `Scope`

`"chart"`, `"symbol"`, or `"symbol+timeframe"`. See [Save and restore](state.md#which-drawings-belong-to-which-market).

### `parseChartState`, `parseLayoutState`

They check a parsed JSON value and return it with its type, or throw [`StateError`](#stateerror).

### `StateError`

An `Error` whose message says where in the state the problem is.

## `svechka/ui`

### `Workspace`

`new Workspace(container, options?)`. The options are [`WorkspaceOptions`](#workspaceoptions).

| Member      | Description                              |
| ----------- | ---------------------------------------- |
| `element`   | The root element                         |
| `layout`    | The [`ChartLayout`](#chartlayout) inside |
| `destroy()` | Removes everything                       |

### `WorkspaceOptions`

All [`LayoutOptions`](#layoutoptions), and `topBar`, `drawingBar`, `legend`, `timeframes`, and `messages`. See [the options](ui.md#options).

### `TopBarItem`

`"symbol"`, `"timeframe"`, `"chartType"`, `"indicators"`, `"scale"`, `"history"`, `"layout"`, `"state"`, `"screenshot"`, or `"fullscreen"`. `TOP_BAR_ITEMS` lists them in the default order.

### `attachLegend`

`attachLegend(chart, { messages }?)` adds the legend to a chart and returns the function that removes it.

### `Messages`

An object from English texts to translations. `ru` is the Russian one.

## `svechka/react`

### `Chart`, `Workspace`

The props are the [`ChartOptions`](#chartoptions) or [`WorkspaceOptions`](#workspaceoptions), and those in the next two sections. `ref` is the `Chart` or `Workspace` instance.

Changed props are applied to the chart, and nothing else is touched, so what the user did stays. Some props matter only at the start:

- `Chart`: `chartTypeOptions`, `indicators`, `drawingScope`, `indicatorScope`, and `state`.
- `Workspace`: `sync`, `charts`, `state`, `timeframes`, and `onChart`. Another `messages`, `topBar`, `drawingBar`, or `legend` builds a new workspace that keeps the state.

`data` and `markers` count as changed when the array is another one.

A chart that comes back into the grid of a `Workspace` gets the current props. It keeps the `chartType`, `scaleMode`, and `colors` that its user chose.

### `ChartProps`

`className`, `style`, `on` as an object of [`ChartEventHandlers`](#charteventhandlers), and `onReady(chart)`.

### `WorkspaceProps`

`className`, `style`, and `onReady(workspace)`, which runs again when changed props needed a new workspace.

### `ChartEventHandlers`

Optional handlers by event name, for example `{ crosshair: (at) => {} }`. The names are those of [`ChartEvents`](#chartevents). The type is in `svechka/react` and `svechka/svelte`.

## `svechka/vue`

`Chart` and `Workspace` take the same options as props. They follow changes as the React components do. `Chart` emits `ready` with the instance and every event of [`ChartEvents`](#chartevents). `Workspace` emits `ready`. A template ref has the instance as `chart` or `workspace`.

Vue compares arrays by identity here, so pass a new array for new bars.

## `svechka/svelte`

`Chart` and `Workspace` take the same options as props. They follow changes as the React components do. Bind the instance with `bind:chart` or `bind:workspace`. For bars and markers use `$state.raw` and assign a new array.

### `ChartProps`

`class`, `style`, `on` as an object of [`ChartEventHandlers`](#charteventhandlers), `onready(chart)`, and the bindable `chart`.

### `WorkspaceProps`

`class`, `style`, `onready(workspace)`, and the bindable `workspace`.

## `svechka/element`

### `SvechkaChartElement`

Importing the module defines `<svechka-chart>`, a `Workspace` in a shadow root. It is 400 pixels high unless your CSS says otherwise.

| Attribute                                                                        | Value                                |
| -------------------------------------------------------------------------------- | ------------------------------------ |
| `symbol`, `timeframe`, `chart-type`, `scale-mode`, `theme`, `timezone`, `locale` | As the chart option of that name     |
| `layout`                                                                         | A [`LayoutId`](#layoutid)            |
| `top-bar`                                                                        | Items separated by spaces, or `none` |
| `drawing-bar`, `legend`                                                          | `none` hides it                      |

| Property                              | Value                                                                                                                                             |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `feed`, `data`, `markers`, `messages` | As the option of that name                                                                                                                        |
| `options`                             | All other [`WorkspaceOptions`](#workspaceoptions). Attributes and the other properties win over it                                                |
| `state`                               | The current [`LayoutState`](#layoutstate). Set it to restore one. Throws [`StateError`](#stateerror) when it is not valid. `null` changes nothing |
| `workspace`                           | The [`Workspace`](#workspace), or `null` while the element is not in a page. Read-only                                                            |

The element sends `ready` when its workspace exists and `statechange` when `state` would return something new. `SvechkaChartElement.observedAttributes` lists the attributes.

You can set attributes and properties in any order. The element applies them together, right after the current script has run.
