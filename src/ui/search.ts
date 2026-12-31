import { el, icon, moveFocusWithArrows, setText } from "./dom";
import { closeOnBackdrop, openDialog } from "./dialog";
import { ICONS } from "./icons";
import type { Translate } from "./messages";

export interface SearchResult {
  title: string;
  detail?: string;
  hint?: string;
  /** Text at the end of the row, read again after every pick. */
  badge?: () => string;
  /** Returns what to announce when the dialog stays open, or null to close it. */
  pick: () => string | null;
}

interface SearchOptions {
  host: HTMLElement;
  t: Translate;
  title: string;
  placeholder: string;
  /** Milliseconds without typing before `find` runs. */
  delay: number;
  find: (query: string) => readonly SearchResult[] | Promise<readonly SearchResult[]>;
}

/**
 * A dialog with a search box and a list. Arrow keys walk from the box into the list, Enter in the
 * box picks the first result, and typing in the list goes back to the box.
 */
export const openSearch = ({ host, t, title, placeholder, delay, find }: SearchOptions): void => {
  const input = el("input", {
    class: "svechka-search-input",
    type: "text",
    autocomplete: "off",
    autocapitalize: "off",
    spellcheck: "false",
    enterkeyhint: "go",
    autofocus: true,
    placeholder,
    "aria-label": placeholder,
    input: () => {
      clearTimeout(timer);
      timer = window.setTimeout(search, delay);
    },
  });
  const list = el("div", { class: "svechka-results" });
  const note = el("p", { class: "svechka-search-note", role: "status" });
  let timer = 0;
  /** What the list shows, or will once the latest search has answered. */
  let shown: { query: string; done: Promise<void> } | null = null;

  const pick = (result: SearchResult, badge: HTMLElement) => {
    const said = result.pick();
    if (said === null) return dialog.close();
    note.textContent = said;
    if (result.badge) setText(badge, result.badge());
  };

  const show = (results: readonly SearchResult[]) => {
    list.replaceChildren(
      ...results.map((result) => {
        const badge = el("span", { class: "svechka-result-badge" }, result.badge?.() ?? "");
        return el(
          "button",
          { type: "button", class: "svechka-result", click: () => pick(result, badge) },
          el("span", { class: "svechka-result-title" }, result.title),
          result.detail ? el("span", { class: "svechka-result-detail" }, result.detail) : null,
          result.hint ? el("span", { class: "svechka-result-hint" }, result.hint) : null,
          badge,
        );
      }),
    );
  };

  const search = (): Promise<void> => {
    clearTimeout(timer);
    const query = input.value.trim();
    if (shown?.query === query) return shown.done;
    const run = async () => {
      note.textContent = t("Loading…");
      try {
        const results = await find(query);
        if (shown?.query !== query) return;
        show(results);
        note.textContent = results.length || !query ? "" : t("Nothing found");
      } catch (error) {
        if (shown?.query !== query) return;
        show([]);
        // Enter tries again.
        shown = null;
        note.textContent = t("Search failed: {reason}", {
          reason: error instanceof Error ? error.message : String(error),
        });
      }
    };
    shown = { query, done: run() };
    return shown.done;
  };

  input.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      list.querySelector("button")?.focus();
    } else if (event.key === "Enter") {
      event.preventDefault();
      // The key that opened the dialog may still be down.
      if (event.repeat) return;
      // Enter may come before the results for what was typed last, and by the time they are here
      // the user may have closed the dialog or typed on.
      const asked = search();
      void asked.then(() => {
        const current = shown?.done === asked && shown.query === input.value.trim();
        if (dialog.open && current) list.querySelector("button")?.click();
      });
    }
  });
  list.addEventListener("keydown", (event) => {
    const first = event.target === list.firstElementChild && event.key === "ArrowUp";
    const typed = event.key.length === 1 && event.key !== " " && !event.ctrlKey && !event.metaKey;
    if (!first && !typed) return;
    if (first) event.preventDefault();
    event.stopImmediatePropagation();
    // The browser puts the typed character into the box, which now has the focus.
    input.focus();
  });
  moveFocusWithArrows(list, ".svechka-result");

  const dialog = openDialog({
    host,
    title,
    t,
    content: [el("div", { class: "svechka-search-box" }, icon(ICONS.search), input), list, note],
    closed: () => clearTimeout(timer),
  });
  dialog.classList.add("svechka-search");
  closeOnBackdrop(dialog);
  void search();
};
