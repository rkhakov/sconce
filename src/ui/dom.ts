import type { Chart } from "../chart/chart";

type Child = Node | string | null;

/** Functions are event listeners; booleans set or leave out an attribute, except for `aria-*`. */
type Props = Readonly<
  Record<string, string | number | boolean | ((event: never) => void) | undefined>
>;

export const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] => {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (typeof value === "function") element.addEventListener(name, value as EventListener);
    else if (typeof value === "boolean" && !name.startsWith("aria-"))
      element.toggleAttribute(name, value);
    else if (value !== undefined) element.setAttribute(name, String(value));
  }
  element.append(...children.filter((child) => child !== null));
  return element;
};

/** `markup` is the inside of a 24×24 stroke icon, as in the registries. */
export const icon = (markup: string): SVGSVGElement => {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "svechka-icon");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = markup;
  return svg;
};

interface ButtonProps {
  /** Accessible name and tooltip. */
  label: string;
  icon?: string;
  text?: Child;
  class?: string;
  click?: () => void;
}

export const button = ({
  label,
  icon: markup,
  text = null,
  class: extra = "",
  click,
}: ButtonProps) =>
  el(
    "button",
    {
      type: "button",
      class: `svechka-button ${extra}`.trim(),
      "aria-label": label,
      title: label,
      click,
    },
    markup ? icon(markup) : null,
    text,
  );

export const setLabel = (element: HTMLElement, label: string): void => {
  element.title = label;
  element.setAttribute("aria-label", label);
};

const shownIcons = new WeakMap<HTMLElement, string>();

export const setIcon = (element: HTMLElement, markup: string): void => {
  if (shownIcons.get(element) === markup) return;
  shownIcons.set(element, markup);
  element.querySelector("svg")!.replaceWith(icon(markup));
};

export const setPressed = (element: HTMLElement, pressed: boolean): void =>
  element.setAttribute("aria-pressed", String(pressed));

/** For when the focused button goes away: the page would get the focus, and shortcuts would stop. */
export const focusChart = (chart: Chart): void =>
  chart.element.querySelector<HTMLElement>(".svechka-surface")!.focus({ preventScroll: true });

export const setDisabled = (element: HTMLButtonElement, disabled: boolean, chart: Chart): void => {
  if (disabled && element.matches(":focus")) focusChart(chart);
  element.disabled = disabled;
};

/** Writes only what is new, so that the legend does not cause layout on every frame. */
export const setText = (element: HTMLElement, text: string): void => {
  if (element.textContent !== text) element.textContent = text;
};

interface FrameTask {
  /** Runs the task in the next frame, once, however often it is asked to. */
  request(): void;
  cancel(): void;
}

export const perFrame = (task: () => void): FrameTask => {
  let frame = 0;
  return {
    request: () => {
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        task();
      });
    },
    cancel: () => cancelAnimationFrame(frame),
  };
};

/** Arrow keys, Home and End move the focus between the buttons and fields of `container`. */
export const moveFocusWithArrows = (container: HTMLElement, selector: string): void =>
  container.addEventListener("keydown", (event) => {
    const items = [...container.querySelectorAll<HTMLElement>(selector)];
    const at = items.indexOf(event.target as HTMLElement);
    if (at < 0) return;
    const to = {
      ArrowDown: at + 1,
      ArrowRight: at + 1,
      ArrowUp: at - 1,
      ArrowLeft: at - 1,
      Home: 0,
      End: -1,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    items.at(to % items.length)!.focus();
  });
