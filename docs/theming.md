# Theming

Every color of the chart and its interface is a CSS variable. The canvas reads the final color from the page, so `var()`, `light-dark()`, `oklch()`, and `color-mix()` all work.

```css
.my-chart {
  --sconce-background: #fffdf7;
  --sconce-up: light-dark(#0a7d4f, #3ecf8e);
  --sconce-down: light-dark(#b3261e, #ff8a80);
}
```

Set the variables on the container or on any element above it.

## Variables

| Variable              | Light     | Dark      | What it colors                             |
| --------------------- | --------- | --------- | ------------------------------------------ |
| `--sconce-background` | `#ffffff` | `#131316` | The chart, and text on colored axis labels |
| `--sconce-panel`      | `#ffffff` | `#1c1c20` | Toolbars, menus, and dialogs               |
| `--sconce-text`       | `#191919` | `#efefef` | Main text and marker labels                |
| `--sconce-muted`      | `#666666` | `#9c9ca3` | Axis labels and secondary text             |
| `--sconce-grid`       | `#eeeeec` | `#1f1f24` | Grid lines                                 |
| `--sconce-border`     | `#dddcd8` | `#2e2e35` | Lines between panes, axes, and toolbars    |
| `--sconce-crosshair`  | `#8a8a86` | `#77777f` | Crosshair lines                            |
| `--sconce-label`      | `#2c2c2e` | `#3a3a42` | Background of the crosshair's axis labels  |
| `--sconce-labelText`  | `#ffffff` | `#ffffff` | Text of the crosshair's axis labels        |
| `--sconce-up`         | `#00897b` | `#1fa896` | Rising bars                                |
| `--sconce-down`       | `#d9363e` | `#e5484d` | Falling bars                               |
| `--sconce-accent`     | `#257de0` | `#338ced` | Selection, focus, and new drawings         |
| `--sconce-series1`    | `#257de0` | `#338ced` | Indicator lines                            |
| `--sconce-series2`    | `#f47230` | `#e76624` | Indicator lines                            |
| `--sconce-series3`    | `#00b894` | `#00a888` | Indicator lines                            |
| `--sconce-series4`    | `#f2a600` | `#d28e05` | Indicator lines                            |
| `--sconce-series5`    | `#ee7fac` | `#e24d8b` | Indicator lines                            |
| `--sconce-series6`    | `#008a17` | `#0aac23` | Indicator lines                            |
| `--sconce-series7`    | `#6a4ce2` | `#9887ef` | Indicator lines                            |
| `--sconce-series8`    | `#ec4647` | `#eb6263` | Indicator lines                            |

Two variables are not colors:

- `--sconce-font` is the font family of the chart and its interface. The default is the system font. If you use a web font, load it before you create the chart, because the canvas does not repaint when a font arrives.
- `--sconce-radius` is the corner radius of buttons, menus, and dialogs. The default is `6px`.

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

If your app has its own color variables, point Sconce's to them:

```css
.my-chart {
  --sconce-background: var(--card);
  --sconce-panel: var(--card);
  --sconce-text: var(--foreground);
  --sconce-muted: var(--muted-foreground);
  --sconce-border: var(--border);
  --sconce-grid: color-mix(in srgb, var(--border) 50%, transparent);
  --sconce-accent: var(--primary);
}
```

Put this on the container rather than on `:root`. A variable is resolved where it is declared, so a mapping on `:root` does not see a `.dark` class further down the page.

## Colors for one chart

The `colors` option sets colors for a single chart, by the name of the variable without the prefix. They win over CSS and are part of the saved state.

```ts
chart.setOptions({ colors: { background: "#fff8e7", up: "royalblue" } });
```

## Color names in settings

Colors of indicators, drawings, markers, and overlays can be:

- Any CSS color, such as `"#ff8800"`.
- The name of a variable without the prefix, such as `"up"` or `"series2"`.
- A name with an opacity in percent, such as `"up/50"`.

Prefer names. They keep working when the user switches between light and dark.
