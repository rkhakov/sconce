/**
 * Theme tokens. Every token is a CSS variable (`--svechka-up`, `--svechka-series1`, …) that a page can
 * set on the chart container or any ancestor. The canvas reads the resolved values, so `var()`,
 * `light-dark()`, `oklch()` and `color-mix()` all work.
 */
export interface ThemeColors {
  background: string;
  /** Menus, dialogs and toolbars. */
  panel: string;
  text: string;
  /** Axis labels and secondary text. */
  muted: string;
  grid: string;
  border: string;
  crosshair: string;
  /** Fill behind the crosshair's axis labels. */
  label: string;
  labelText: string;
  up: string;
  down: string;
  /** Selection, focus and active buttons. */
  accent: string;
  series1: string;
  series2: string;
  series3: string;
  series4: string;
  series5: string;
  series6: string;
  series7: string;
  series8: string;
}

export interface Theme extends ThemeColors {
  /** CSS font family used on the canvas and in the default UI. */
  font: string;
}

/** The two built-in palettes, also used where there is no CSS engine (tests, workers). */
export const LIGHT: ThemeColors = {
  background: "#ffffff",
  panel: "#ffffff",
  text: "#191919",
  muted: "#666666",
  grid: "#eeeeec",
  border: "#dddcd8",
  crosshair: "#8a8a86",
  label: "#2c2c2e",
  labelText: "#ffffff",
  up: "#00897b",
  down: "#d9363e",
  accent: "#257de0",
  series1: "#257de0",
  series2: "#f47230",
  series3: "#00b894",
  series4: "#f2a600",
  series5: "#ee7fac",
  series6: "#008a17",
  series7: "#6a4ce2",
  series8: "#ec4647",
};

export const DARK: ThemeColors = {
  background: "#131316",
  panel: "#1c1c20",
  text: "#efefef",
  muted: "#9c9ca3",
  grid: "#1f1f24",
  border: "#2e2e35",
  crosshair: "#77777f",
  label: "#3a3a42",
  labelText: "#ffffff",
  up: "#1fa896",
  down: "#e5484d",
  accent: "#338ced",
  series1: "#338ced",
  series2: "#e76624",
  series3: "#00a888",
  series4: "#d28e05",
  series5: "#e24d8b",
  series6: "#0aac23",
  series7: "#9887ef",
  series8: "#eb6263",
};

export const DEFAULT_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export const THEME_TOKENS = Object.keys(LIGHT) as (keyof ThemeColors)[];

/** The color at `percent` of its opacity. */
export const fade = (color: string, percent: number | string): string =>
  `color-mix(in srgb, ${color} ${percent}%, transparent)`;

/**
 * `"up"` becomes the theme's up color and `"up/50"` the same at 50% opacity. Any other string is
 * already a CSS color.
 */
export const resolveColor = (theme: ThemeColors, color: string): string => {
  const [token, opacity] = color.split("/") as [string, string?];
  if (!Object.hasOwn(LIGHT, token)) return color;
  const resolved = theme[token as keyof ThemeColors];
  return opacity ? fade(resolved, opacity) : resolved;
};

const checked = new Map<string, boolean>();
let tester: OffscreenCanvasRenderingContext2D | null = null;

/**
 * Whether `resolveColor` can turn this into something the canvas accepts. It refuses CSS that needs
 * an element, such as `var()` and `light-dark()`: a fill then keeps the color before, and a gradient
 * throws. Without a canvas to ask every string passes.
 */
export const isColor = (color: string): boolean => {
  let valid = checked.get(color);
  if (valid === undefined) {
    tester ??=
      typeof OffscreenCanvas === "undefined" ? null : new OffscreenCanvas(1, 1).getContext("2d");
    const css = resolveColor(LIGHT, color);
    // A color that is refused leaves the one before.
    const [first, second] = ["#000000", "#ffffff"].map((before) => {
      if (!tester) return;
      tester.fillStyle = before;
      tester.fillStyle = css;
      return tester.fillStyle;
    });
    valid = first === second;
    checked.set(color, valid);
  }
  return valid;
};

/** CSS value of a token: what the page set, or the built-in color for the current scheme. */
export const tokenValue = (token: keyof ThemeColors): string =>
  `var(--svechka-${token}, light-dark(${LIGHT[token]}, ${DARK[token]}))`;

const PAGE_COLORS = Object.fromEntries(
  THEME_TOKENS.map((token) => [token, tokenValue(token)]),
) as Record<keyof ThemeColors, string>;

/**
 * CSS for one of a chart's own colors. A token means the color of the page there, so that `up` and
 * `down` can change places. The chart's own variables would refer to each other in a circle.
 */
export const pageColor = (color: string): string => resolveColor(PAGE_COLORS, color);

/** Private copies (`--_up`) that a chart's own `colors` can override without touching the page's. */
export const themeVariables = THEME_TOKENS.map(
  (token) => `--_${token}: ${tokenValue(token)};`,
).join("\n  ");

/** Resolves every token on `probe`, an empty element inside the chart. */
export const readTheme = (probe: HTMLElement): Theme => {
  const computed = getComputedStyle(probe);
  const colors = { ...(computed.colorScheme === "dark" ? DARK : LIGHT) };
  for (const token of THEME_TOKENS) {
    probe.style.color = `var(--_${token})`;
    const color = computed.color;
    // jsdom has no CSS variables and echoes the declaration back.
    if (color && !color.startsWith("var(")) colors[token] = color;
  }
  return { ...colors, font: computed.fontFamily || DEFAULT_FONT };
};
