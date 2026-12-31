import { resolveColor, THEME_TOKENS, type ThemeColors } from "../view/theme";
import { button, el, moveFocusWithArrows, setPressed } from "./dom";
import type { Translate } from "./messages";
import { attachPanel } from "./panel";

const VARIABLES = Object.fromEntries(
  THEME_TOKENS.map((token) => [token, `var(--_${token})`]),
) as Record<keyof ThemeColors, string>;

/** CSS for a stored color. Tokens stay variables, so they follow the theme by themselves. */
export const cssColor = (color: string): string => resolveColor(VARIABLES, color);

const PALETTE = [
  "text",
  "muted",
  "accent",
  "up",
  "down",
  "series1",
  "series2",
  "series3",
  "series4",
  "series5",
  "series6",
  "series7",
  "series8",
] as const satisfies readonly (keyof ThemeColors)[];

const paletteName = (t: Translate, token: (typeof PALETTE)[number]): string => {
  switch (token) {
    case "text":
      return t("Text color");
    case "muted":
      return t("Muted color");
    case "accent":
      return t("Accent color");
    case "up":
      return t("Color of rising bars");
    case "down":
      return t("Color of falling bars");
    default:
      return t("Color {n}", { n: token.slice(-1) });
  }
};

interface PickedColor {
  /** A theme token or `#rrggbb`. */
  base: string;
  /** 0 to 100. */
  opacity: number;
}

const byte = (value: number) => Math.round(value).toString(16).padStart(2, "0");

/** Splits any stored color. `swatch` shows it, which lets the browser parse what is not ours. */
const readColor = (color: string, swatch: HTMLElement): PickedColor => {
  const [token, opacity] = color.split("/") as [string, string?];
  if ((THEME_TOKENS as readonly string[]).includes(token))
    return { base: token, opacity: Number(opacity ?? 100) };
  // As `writeColor` leaves it. The pixel of a faint color would have lost its hue.
  if (/^#[\da-f]{8}$/i.test(color))
    return { base: color.slice(0, 7), opacity: Math.round(parseInt(color.slice(7), 16) / 2.55) };
  const { hex, alpha } = pixelOf(swatch);
  return { base: hex, opacity: Math.round(alpha * 100) };
};

const pixelOf = (swatch: HTMLElement): { hex: string; alpha: number } => {
  const canvas = el("canvas", { width: 1, height: 1 }).getContext("2d")!;
  canvas.fillStyle = getComputedStyle(swatch).backgroundColor;
  canvas.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = [...canvas.getImageData(0, 0, 1, 1).data] as [
    number,
    number,
    number,
    number,
  ];
  return { hex: `#${byte(r)}${byte(g)}${byte(b)}`, alpha: a / 255 };
};

const writeColor = ({ base, opacity }: PickedColor): string => {
  if (opacity === 100) return base;
  return base.startsWith("#") ? base + byte(opacity * 2.55) : `${base}/${opacity}`;
};

interface ColorButton {
  element: HTMLElement;
  show: (color: string) => void;
}

/** A swatch that opens a palette of theme colors, any other color and opacity. */
export const colorButton = (
  t: Translate,
  label: string,
  initial: string,
  change: (color: string) => void,
  closed?: () => void,
): ColorButton => {
  let color = initial;
  const swatch = el("span", { class: "svechka-swatch-color" });
  const trigger = button({ label, class: "svechka-swatch" });
  trigger.append(swatch);
  const show = (next: string) => {
    color = next;
    swatch.style.backgroundColor = cssColor(next);
  };
  show(initial);

  attachPanel(trigger, (panel) => {
    let picked = readColor(color, swatch);
    const pick = (patch: Partial<PickedColor>) => {
      picked = { ...picked, ...patch };
      show(writeColor(picked));
      change(color);
      refresh();
    };
    const swatches = PALETTE.map((token) => {
      const option = button({
        label: paletteName(t, token),
        class: "svechka-palette-color",
        click: () => pick({ base: token }),
      });
      option.style.setProperty("--_color", `var(--_${token})`);
      return option;
    });
    const refresh = () => {
      swatches.forEach((option, i) => setPressed(option, picked.base === PALETTE[i]));
      share.textContent = `${picked.opacity}%`;
    };
    const share = el("output");
    const custom = el("input", {
      type: "color",
      class: "svechka-color-input",
      value: picked.base.startsWith("#") ? picked.base : pixelOf(swatch).hex,
      input: () => pick({ base: custom.value }),
    });
    const opacity = el("input", {
      type: "range",
      class: "svechka-range",
      min: 0,
      max: 100,
      value: picked.opacity,
      input: () => pick({ opacity: Number(opacity.value) }),
    });
    const palette = el("div", { class: "svechka-palette" }, ...swatches);
    moveFocusWithArrows(palette, ".svechka-palette-color");
    refresh();
    panel.classList.add("svechka-color-panel");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", label);
    panel.append(
      palette,
      el("label", { class: "svechka-row" }, t("Other color"), custom),
      el("label", { class: "svechka-row" }, t("Opacity"), opacity, share),
    );
    const focus = swatches[Math.max(0, PALETTE.indexOf(picked.base as "text"))]!;
    return { focus, closed };
  });
  return { element: trigger, show };
};
