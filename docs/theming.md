# Theming

Every color of the chart and its interface is a CSS variable. The canvas reads the final color from the page, so `var()`, `light-dark()`, `oklch()`, and `color-mix()` all work.

```css
.my-chart {
  --svechka-background: #fffdf7;
  --svechka-up: light-dark(#0a7d4f, #3ecf8e);
  --svechka-down: light-dark(#b3261e, #ff8a80);
}
```

Set the variables on the container or on any element above it.

## Variables

| Variable               | Light     | Dark      | What it colors                             |
| ---------------------- | --------- | --------- | ------------------------------------------ |
| `--svechka-background` | `#ffffff` | `#131316` | The chart, and text on colored axis labels |
| `--svechka-panel`      | `#ffffff` | `#1c1c20` | Toolbars, menus, and dialogs               |
| `--svechka-text`       | `#191919` | `#efefef` | Main text and marker labels                |
| `--svechka-muted`      | `#666666` | `#9c9ca3` | Axis labels and secondary text             |
| `--svechka-grid`       | `#eeeeec` | `#1f1f24` | Grid lines                                 |
| `--svechka-border`     | `#dddcd8` | `#2e2e35` | Lines between panes, axes, and toolbars    |
| `--svechka-crosshair`  | `#8a8a86` | `#77777f` | Crosshair lines                            |
| `--svechka-label`      | `#2c2c2e` | `#3a3a42` | Background of the crosshair's axis labels  |
| `--svechka-labelText`  | `#ffffff` | `#ffffff` | Text of the crosshair's axis labels        |
| `--svechka-up`         | `#00897b` | `#1fa896` | Rising bars                                |
| `--svechka-down`       | `#d9363e` | `#e5484d` | Falling bars                               |
| `--svechka-accent`     | `#257de0` | `#338ced` | Selection, focus, and new drawings         |
| `--svechka-series1`    | `#257de0` | `#338ced` | Indicator lines                            |
| `--svechka-series2`    | `#f47230` | `#e76624` | Indicator lines                            |
| `--svechka-series3`    | `#00b894` | `#00a888` | Indicator lines                            |
| `--svechka-series4`    | `#f2a600` | `#d28e05` | Indicator lines                            |
| `--svechka-series5`    | `#ee7fac` | `#e24d8b` | Indicator lines                            |
| `--svechka-series6`    | `#008a17` | `#0aac23` | Indicator lines                            |
| `--svechka-series7`    | `#6a4ce2` | `#9887ef` | Indicator lines                            |
| `--svechka-series8`    | `#ec4647` | `#eb6263` | Indicator lines                            |

Two variables are not colors:

- `--svechka-font` is the font family of the chart and its interface. The default is the system font. If you use a web font, load it before you create the chart, because the canvas does not repaint when a font arrives.
- `--svechka-radius` is the corner radius of buttons, menus, and dialogs. The default is `6px`.

## Light and dark

`theme` is `"auto"` by default. The chart then follows the CSS `color-scheme` of the element it is in:

```css
:root {
  color-scheme: light dark;
}
```

This page follows the system. If your app switches with a class, set `color-scheme` there:

```css
:root {
  color-scheme: light;
}
:root.dark {
  color-scheme: dark;
}
```

A page that never sets `color-scheme` is light, so its charts are light. To override the page, use `theme: "light"` or `theme: "dark"`.

The chart reads the colors again when `class`, `style`, `data-theme`, or `data-mode` changes on `<html>` or `<body>`, and when the system setting changes. If your app switches the theme on another element, call `chart.refreshTheme()` afterwards.

## Map the variables of your app

If your app has its own color variables, point Svechka's to them:

```css
.my-chart {
  --svechka-background: var(--card);
  --svechka-panel: var(--card);
  --svechka-text: var(--foreground);
  --svechka-muted: var(--muted-foreground);
  --svechka-border: var(--border);
  --svechka-grid: color-mix(in srgb, var(--border) 50%, transparent);
  --svechka-accent: var(--primary);
}
```

Put this on the container rather than on `:root`. A variable is resolved where it is declared, so a mapping on `:root` does not see a `.dark` class further down the page.

## Colors for one chart

The `colors` option sets colors for a single chart, by the name of the variable without the prefix. They win over CSS and are part of the saved state. A value is any CSS color, also with `var()`, or a [color name](#color-names-in-settings).

```ts
chart.setOptions({ colors: { background: "#fff8e7", up: "royalblue" } });
```

## Color names in settings

Colors of indicators, drawings, markers, and overlays can be:

- A color such as `"#ff8800"`, `"royalblue"`, or `"oklch(0.7 0.2 145)"`.
- The name of a variable without the prefix, such as `"up"` or `"series2"`.
- A name with an opacity in percent, such as `"up/50"`.

`var()` and `light-dark()` do not work here, because a canvas does not know the CSS of the page. Set a variable such as `--svechka-series1` to your color in CSS and use the name `"series1"`.

Prefer names. They keep working when the user switches between light and dark.
