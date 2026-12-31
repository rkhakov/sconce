import { button, el } from "./dom";
import { ICONS } from "./icons";
import type { Translate } from "./messages";

interface DialogOptions {
  /** Element the dialog is added to. It takes theme and shadow root from there. */
  host: HTMLElement;
  title: string;
  t: Translate;
  content: readonly HTMLElement[];
  /** Runs once when the dialog has closed, however that happened. */
  closed?: () => void;
}

/** Lets the header move the dialog, to see the chart behind it. */
const makeMovable = (dialog: HTMLElement, header: HTMLElement): void => {
  const offset = { x: 0, y: 0 };
  let grab = { x: 0, y: 0, top: 0 };
  header.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || (event.target as Element).closest("button")) return;
    header.setPointerCapture(event.pointerId);
    const { top } = dialog.getBoundingClientRect();
    grab = { x: event.clientX - offset.x, y: event.clientY - offset.y, top: top - offset.y };
  });
  header.addEventListener("pointermove", (event) => {
    if (!header.hasPointerCapture(event.pointerId)) return;
    // The held part of the header stays inside the window.
    offset.x = Math.max(0, Math.min(innerWidth, event.clientX)) - grab.x;
    offset.y = Math.max(-grab.top, Math.min(innerHeight, event.clientY) - grab.y);
    dialog.style.translate = `${offset.x}px ${offset.y}px`;
  });
};

/** Opens a native modal dialog. Escape and the close button close it. */
export const openDialog = ({ host, title, t, content, closed }: DialogOptions) => {
  const close = () => dialog.close();
  const header = el(
    "div",
    { class: "svechka-dialog-header" },
    el("h2", { class: "svechka-dialog-title" }, title),
    button({ label: t("Close dialog"), icon: ICONS.close, click: close }),
  );
  const dialog = el("dialog", { class: "svechka-dialog", "aria-label": title }, header, ...content);
  dialog.addEventListener("close", () => {
    dialog.remove();
    closed?.();
  });
  makeMovable(dialog, header);
  host.append(dialog);
  dialog.showModal();
  return dialog;
};

/** Closes the dialog on a click beside it. */
export const closeOnBackdrop = (dialog: HTMLDialogElement): void => {
  // The backdrop is part of the dialog, and so is the space between its elements.
  const isBeside = ({ target, clientX: x, clientY: y }: MouseEvent) => {
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    return target === dialog && (x < left || x > right || y < top || y > bottom);
  };
  // A click that began inside, as when selecting text, does not count.
  let outside = false;
  dialog.addEventListener("pointerdown", (event) => (outside = isBeside(event)));
  dialog.addEventListener("click", (event) => {
    if (outside && isBeside(event)) dialog.close();
  });
};

export const openMessage = (
  host: HTMLElement,
  t: Translate,
  title: string,
  detail: string,
): void => {
  const dialog = openDialog({
    host,
    title,
    t,
    content: [
      el("p", { class: "svechka-message" }, detail),
      el(
        "div",
        { class: "svechka-dialog-footer" },
        el(
          "button",
          {
            type: "button",
            class: "svechka-primary",
            autofocus: true,
            click: () => dialog.close(),
          },
          t("OK"),
        ),
      ),
    ],
  });
  dialog.setAttribute("role", "alertdialog");
};
