import { button, el, icon, moveFocusWithArrows } from "./dom";
import { ICONS } from "./icons";

const GAP = 4;
const MARGIN = 8;

/** Puts the panel under its button, or over it where there is more room, inside the window. */
const place = (panel: HTMLElement, trigger: HTMLElement): void => {
  const { innerWidth, innerHeight } = window;
  const from = trigger.getBoundingClientRect();
  const above = from.top - GAP - MARGIN;
  const below = innerHeight - from.bottom - GAP - MARGIN;
  panel.style.maxHeight = "";
  const up = panel.offsetHeight > below && above > below;
  panel.style.maxHeight = `${up ? above : below}px`;
  const left = Math.max(MARGIN, Math.min(from.left, innerWidth - panel.offsetWidth - MARGIN));
  const top = up ? from.top - GAP - panel.offsetHeight : from.bottom + GAP;
  panel.style.translate = `${Math.round(left)}px ${Math.round(top)}px`;
};

/**
 * Makes a button open a panel in the browser's top layer, where nothing can clip it. The panel
 * exists only while it is open. `build` returns its content and may focus it once shown.
 */
export const attachPanel = (
  trigger: HTMLButtonElement,
  build: (panel: HTMLElement, close: () => void) => { focus: HTMLElement; closed?: () => void },
): void => {
  trigger.setAttribute("aria-expanded", "false");
  trigger.addEventListener("click", (event) => {
    // It is open, and the browser is about to close it.
    if (trigger.popoverTargetElement) return;
    event.preventDefault();
    const panel = el("div", { class: "svechka-panel", popover: "auto" });
    const { focus, closed } = build(panel, () => panel.hidePopover());
    trigger.after(panel);
    panel.showPopover();
    trigger.popoverTargetElement = panel;
    trigger.setAttribute("aria-expanded", "true");
    place(panel, trigger);
    focus.focus();

    const listeners = new AbortController();
    const follow = () => (panel.isConnected ? place(panel, trigger) : listeners.abort());
    const { signal } = listeners;
    // Capture: the page may scroll any element around the chart.
    window.addEventListener("scroll", follow, { signal, capture: true, passive: true });
    window.addEventListener("resize", follow, { signal });
    panel.addEventListener("beforetoggle", (toggle) => {
      if (toggle.newState !== "closed") return;
      trigger.setAttribute("aria-expanded", "false");
      listeners.abort();
      closed?.();
    });
    panel.addEventListener("toggle", (toggle) => {
      if (toggle.newState !== "closed") return;
      trigger.popoverTargetElement = null;
      panel.remove();
    });
  });
};

interface MenuItem {
  label: string;
  icon?: string;
  run: () => void;
}

export type MenuSection = { heading?: string } & (
  | { kind: "actions"; items: readonly MenuItem[] }
  /** One of several; `tiles` shows only the icons, side by side. */
  | { kind: "choices" | "tiles"; items: readonly (MenuItem & { checked: boolean })[] }
  /** Each on or off. The menu stays open. */
  | { kind: "switches"; items: readonly (MenuItem & { checked: boolean })[] }
);

const ROLES = {
  actions: "menuitem",
  choices: "menuitemradio",
  tiles: "menuitemradio",
  switches: "menuitemcheckbox",
} as const;

/** Turns a button into a menu button. `sections` runs each time the menu opens. */
export const attachMenu = (
  trigger: HTMLButtonElement,
  sections: () => readonly MenuSection[],
): void => {
  trigger.setAttribute("aria-haspopup", "menu");
  trigger.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown" || trigger.popoverTargetElement) return;
    event.preventDefault();
    trigger.click();
  });
  attachPanel(trigger, (panel, close) => {
    panel.setAttribute("role", "menu");
    panel.setAttribute("aria-label", trigger.getAttribute("aria-label")!);
    for (const section of sections()) {
      const { kind, heading, items } = section;
      const group = el("div", { class: `svechka-menu-${kind}`, role: "group" });
      if (heading) {
        group.setAttribute("aria-label", heading);
        group.append(el("div", { class: "svechka-menu-heading", "aria-hidden": true }, heading));
      }
      for (const item of items) {
        const checked = "checked" in item ? (item.checked as boolean) : undefined;
        const row = button({ label: item.label, class: "svechka-menu-item" });
        row.setAttribute("role", ROLES[kind]);
        if (checked !== undefined) row.setAttribute("aria-checked", String(checked));
        if (item.icon) row.append(icon(item.icon));
        if (kind !== "tiles") {
          row.removeAttribute("title");
          row.append(el("span", { class: "svechka-menu-label" }, item.label));
        }
        if (kind === "choices" || kind === "switches") {
          const mark = icon(ICONS.check);
          mark.classList.add("svechka-check");
          row.append(mark);
        }
        row.addEventListener("click", () => {
          if (kind !== "switches") close();
          else row.setAttribute("aria-checked", String(row.ariaChecked !== "true"));
          item.run();
        });
        group.append(row);
      }
      panel.append(group);
    }
    moveFocusWithArrows(panel, ".svechka-menu-item");
    const current = '[role="menuitemradio"][aria-checked="true"]';
    return {
      focus: (panel.querySelector(current) ??
        panel.querySelector(".svechka-menu-item")) as HTMLElement,
    };
  });
};
