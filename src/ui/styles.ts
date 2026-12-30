import { DEFAULT_FONT, themeVariables } from "../view/theme";

/** Everything the interface draws itself, as opposed to the charts inside the workspace. */
const PARTS =
  ":is(.sconce-top-bar, .sconce-drawing-bar, .sconce-legend, .sconce-toolbar, .sconce-dialog, .sconce-panel)";

export const UI_STYLES = `
.sconce-ui {
  ${themeVariables}
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--_background);
  letter-spacing: normal;
  container: sconce-ui / inline-size;
}
.sconce-body { display: flex; flex: 1; min-height: 0; }
.sconce-stage { flex: 1; min-width: 0; min-height: 0; }

${PARTS}, ${PARTS} * { box-sizing: border-box; }
${PARTS} {
  --_radius: var(--sconce-radius, 6px);
  --_size: 30px;
  color: var(--_text);
  font: 400 13px/1.4 var(--sconce-font, ${DEFAULT_FONT});
  letter-spacing: normal;
  text-align: start;
  text-transform: none;
  white-space: normal;
  accent-color: var(--_accent);
}
${PARTS} [hidden] { display: none; }
@media (pointer: coarse) {
  ${PARTS} { --_size: 38px; }
}

/* Bars */

.sconce-top-bar, .sconce-drawing-bar {
  display: flex;
  flex: none;
  align-items: center;
  background: var(--_panel);
  scrollbar-width: none;
}
.sconce-top-bar::-webkit-scrollbar, .sconce-drawing-bar::-webkit-scrollbar,
.sconce-toolbar::-webkit-scrollbar { display: none; }
.sconce-top-bar {
  min-height: 40px;
  padding: 0 4px;
  border-bottom: 1px solid var(--_border);
  overflow-x: auto;
  overscroll-behavior-x: contain;
}
.sconce-group { display: flex; flex: none; align-items: center; gap: 2px; }
.sconce-group:empty { display: none; }
.sconce-group + .sconce-group::before, .sconce-separator {
  content: "";
  flex: none;
  width: 1px;
  height: 18px;
  margin: 0 5px;
  background: var(--_border);
}
.sconce-far { margin-inline-start: auto; }
.sconce-group + .sconce-far::before { visibility: hidden; }
.sconce-drawing-bar {
  flex-direction: column;
  gap: 2px;
  width: calc(var(--_size) + 14px);
  padding: 6px 0;
  border-inline-end: 1px solid var(--_border);
  overflow-y: auto;
  overscroll-behavior-y: contain;
}
.sconce-drawing-bar .sconce-separator { width: 22px; height: 1px; margin: 5px 0; }

.sconce-button {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: var(--_size);
  height: var(--_size);
  margin: 0;
  padding: 0 6px;
  border: 0;
  border-radius: var(--_radius);
  background: none;
  color: inherit;
  font: inherit;
  font-variant-numeric: tabular-nums;
  text-align: inherit;
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
}
.sconce-button:not(.sconce-swatch, .sconce-palette-color):is(:hover, [aria-expanded="true"]) {
  background: color-mix(in srgb, var(--_text) 8%, transparent);
}
.sconce-button:is([aria-pressed="true"], [data-on]):not(.sconce-palette-color) {
  background: color-mix(in srgb, var(--_accent) 16%, transparent);
}
.sconce-button:is([aria-pressed="true"], [data-on]) > .sconce-icon { color: var(--_accent); }
.sconce-button:disabled { opacity: 0.35; background: none; cursor: default; }
${PARTS} :focus-visible, .sconce-dialog:focus-visible {
  outline: 2px solid var(--_accent);
  outline-offset: -2px;
}
.sconce-icon {
  display: block;
  flex: none;
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
  pointer-events: none;
}
.sconce-symbol { max-width: 36cqw; font-weight: 600; overflow: hidden; text-overflow: ellipsis; }
.sconce-tools { display: contents; }
.sconce-quick { display: flex; gap: 1px; }
.sconce-quick .sconce-button { min-width: 0; padding: 0 7px; }
.sconce-quick .sconce-button[aria-pressed="true"] { font-weight: 600; }
.sconce-timeframe-menu { flex-direction: row-reverse; gap: 0; padding: 0 4px; min-width: 24px; }
.sconce-timeframe-menu:not([data-many]), .sconce-timeframe-menu:not([data-current]) > span { display: none; }

@container sconce-ui (max-width: 900px) {
  .sconce-quick, .sconce-wide-only { display: none; }
  .sconce-timeframe-menu:is([data-many], :not([data-many])), .sconce-timeframe-menu:not([data-current]) > span { display: inline-flex; }
}
@container sconce-ui (max-width: 560px) {
  .sconce-body { flex-direction: column-reverse; }
  .sconce-drawing-bar {
    flex-direction: row;
    width: auto;
    padding: 3px 4px;
    border-inline-end: 0;
    border-top: 1px solid var(--_border);
    overflow: auto hidden;
  }
  .sconce-drawing-bar .sconce-separator { width: 1px; height: 18px; margin: 0 5px; }
}

/* Menus */

.sconce-panel {
  position: fixed;
  inset: 0 auto auto 0;
  width: max-content;
  height: auto;
  max-width: calc(100vw - 16px);
  margin: 0;
  padding: 4px;
  border: 1px solid var(--_border);
  border-radius: calc(var(--_radius) + 2px);
  background: var(--_panel);
  box-shadow: 0 8px 28px rgb(0 0 0 / 0.2);
  overflow: hidden auto;
  overscroll-behavior: contain;
}
.sconce-panel > [role="group"] + [role="group"] {
  margin-top: 4px;
  padding-top: 4px;
  border-top: 1px solid var(--_border);
}
.sconce-menu-heading { padding: 4px 8px 2px; color: var(--_muted); font-size: 11px; }
.sconce-menu-item { display: flex; width: 100%; justify-content: flex-start; gap: 8px; padding: 0 8px; }
.sconce-menu-item:focus-visible { background: color-mix(in srgb, var(--_text) 8%, transparent); }
.sconce-menu-label { flex: 1; padding-inline-end: 16px; }
.sconce-check { width: 16px; height: 16px; color: var(--_accent); visibility: hidden; }
[aria-checked="true"] > .sconce-check { visibility: visible; }
.sconce-menu-tiles { display: grid; grid-template-columns: repeat(6, auto); gap: 2px; justify-content: start; }
.sconce-menu-tiles .sconce-menu-heading { grid-column: 1 / -1; }
.sconce-menu-tiles .sconce-menu-item { width: calc(var(--_size) + 4px); justify-content: center; padding: 0; }
.sconce-menu-tiles .sconce-icon { width: 24px; height: 24px; }
.sconce-menu-tiles [aria-checked="true"] {
  background: color-mix(in srgb, var(--_accent) 16%, transparent);
  color: var(--_accent);
}

/* Colors */

.sconce-swatch { padding: 0; }
.sconce-swatch-color, .sconce-palette-color::before {
  content: "";
  display: block;
  width: 20px;
  height: 20px;
  border-radius: 4px;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--_text) 22%, transparent);
}
.sconce-swatch:hover .sconce-swatch-color, .sconce-palette-color:hover::before {
  box-shadow: inset 0 0 0 1px var(--_text);
}
.sconce-color-panel { padding: 8px; width: 232px; }
.sconce-palette { display: grid; grid-template-columns: repeat(auto-fill, minmax(28px, 1fr)); gap: 2px; margin-bottom: 4px; }
.sconce-palette-color { min-width: 0; height: 28px; padding: 0; }
.sconce-palette-color::before { background: var(--_color); }
.sconce-palette-color[aria-pressed="true"]::before { outline: 2px solid var(--_text); outline-offset: 2px; }
.sconce-color-input { width: 40px; height: 24px; margin: 0; margin-inline-start: auto; padding: 0; border: 0; background: none; cursor: pointer; }

/* Dialogs */

.sconce-dialog {
  position: fixed;
  inset: 0;
  width: min(420px, calc(100vw - 16px));
  height: fit-content;
  max-width: none;
  max-height: calc(100dvh - 16px);
  margin: auto;
  padding: 0;
  border: 1px solid var(--_border);
  border-radius: calc(var(--_radius) + 4px);
  background: var(--_panel);
  box-shadow: 0 16px 56px rgb(0 0 0 / 0.28);
  overflow: hidden;
  overscroll-behavior: contain;
}
.sconce-dialog[open] { display: flex; flex-direction: column; }
.sconce-dialog::backdrop { background: rgb(0 0 0 / 0.36); }
.sconce-live::backdrop { background: none; }
/* Beside the bars that a setting changes most visibly. The header moves it elsewhere. */
@media (min-width: 720px) { .sconce-live { margin-inline-end: 88px; } }
.sconce-dialog-header {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  padding: 8px 8px 8px 16px;
  cursor: grab;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}
.sconce-dialog-title { flex: 1; margin: 0; font: inherit; font-size: 14px; font-weight: 600; }
.sconce-settings { display: flex; flex-direction: column; min-height: 0; margin: 0; }
.sconce-dialog-body { padding: 0 16px 12px; overflow: hidden auto; overscroll-behavior: contain; }
.sconce-section { margin: 14px 0 4px; font: inherit; font-size: 11px; font-weight: 600; color: var(--_muted); }
.sconce-section:first-child { margin-top: 2px; }
.sconce-row { display: flex; align-items: center; gap: 8px; min-height: calc(var(--_size) + 4px); }
.sconce-row-label { display: flex; flex: 1; align-items: center; gap: 8px; min-width: 0; overflow-wrap: anywhere; }
.sconce-row output { width: 38px; color: var(--_muted); font-variant-numeric: tabular-nums; text-align: end; }
.sconce-input {
  width: 180px;
  height: 28px;
  margin: 0;
  padding: 0 8px;
  border: 1px solid var(--_border);
  border-radius: var(--_radius);
  background: var(--_background);
  color: inherit;
  font: inherit;
  font-variant-numeric: tabular-nums;
}
.sconce-input:hover { border-color: var(--_muted); }
.sconce-number { width: 84px; }
.sconce-textarea { height: auto; min-height: 28px; max-height: 120px; padding: 4px 8px; resize: vertical; field-sizing: content; }
.sconce-checkbox { width: 16px; height: 16px; margin: 0; flex: none; cursor: pointer; }
.sconce-range { flex: 1; min-width: 60px; max-width: 136px; margin: 0; cursor: pointer; }
.sconce-plot-row { flex-wrap: wrap; gap: 6px; }
.sconce-plot-row .sconce-row-label { min-width: 90px; cursor: pointer; }
.sconce-plot-row .sconce-number { width: 60px; }
.sconce-plot-row select.sconce-input { width: 104px; }
@media (pointer: coarse) {
  .sconce-input { min-height: 36px; font-size: 16px; }
  .sconce-input:not(.sconce-textarea) { height: 36px; }
  .sconce-plot-row .sconce-number { width: 52px; }
  .sconce-plot-row select.sconce-input { width: 114px; padding: 0 4px; }
  .sconce-plot-row .sconce-row-label { min-width: 88px; }
  .sconce-checkbox { width: 22px; height: 22px; }
}
.sconce-dialog-footer {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 16px;
  border-top: 1px solid var(--_border);
}
.sconce-primary, .sconce-secondary {
  min-height: var(--_size);
  margin: 0;
  padding: 0 14px;
  border: 1px solid var(--_border);
  border-radius: var(--_radius);
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.sconce-secondary:hover { background: color-mix(in srgb, var(--_text) 8%, transparent); }
.sconce-primary { min-width: 72px; border-color: transparent; background: var(--_text); color: var(--_panel); font-weight: 600; }
.sconce-primary:hover { background: color-mix(in srgb, var(--_text) 86%, var(--_panel)); }
.sconce-primary:focus-visible { outline-offset: 2px; }
.sconce-reset { margin-inline-end: auto; padding: 0; border-color: transparent; color: var(--_muted); }
.sconce-reset:hover { background: none; color: var(--_text); }
.sconce-message { margin: 0; padding: 0 16px 16px; overflow-wrap: anywhere; }

.sconce-search { height: min(480px, calc(100dvh - 16px)); }
.sconce-search-box { display: flex; flex: none; align-items: center; gap: 8px; margin: 0 16px 8px; padding: 0 10px; border: 1px solid var(--_border); border-radius: var(--_radius); background: var(--_background); }
.sconce-search-box:focus-within { border-color: var(--_accent); }
.sconce-search-box .sconce-icon { color: var(--_muted); }
.sconce-search-input { flex: 1; min-width: 0; height: 34px; margin: 0; padding: 0; border: 0; outline: 0; background: none; color: inherit; font: inherit; }
.sconce-search-box .sconce-search-input:focus-visible { outline: 0; }
.sconce-search-input::placeholder { color: var(--_muted); opacity: 1; }
@media (pointer: coarse) { .sconce-search-input { height: 40px; font-size: 16px; } }
.sconce-results { flex: 1; min-height: 0; padding: 0 8px; overflow: hidden auto; overscroll-behavior: contain; }
.sconce-result {
  display: flex;
  align-items: baseline;
  gap: 8px;
  width: 100%;
  min-height: var(--_size);
  margin: 0;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--_radius);
  background: none;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
}
.sconce-result:is(:hover, :focus-visible),
.sconce-search-box:focus-within + .sconce-results:not(:hover) > .sconce-result:first-child {
  background: color-mix(in srgb, var(--_text) 8%, transparent);
}
.sconce-result-title { min-width: 0; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sconce-result-detail { flex: 1 1.5 auto; min-width: 48px; color: var(--_muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sconce-result-hint { margin-inline-start: auto; color: var(--_muted); font-size: 11px; white-space: nowrap; }
.sconce-result-badge { min-width: 24px; font-size: 12px; font-variant-numeric: tabular-nums; text-align: end; white-space: nowrap; }
.sconce-result-badge:empty { min-width: 0; }
.sconce-result-title + .sconce-result-badge { margin-inline-start: auto; }
.sconce-search-note { flex: none; min-height: 34px; margin: 0; padding: 8px 16px; color: var(--_muted); font-size: 12px; }

/* Over the chart */

.sconce-toolbar {
  position: absolute;
  bottom: 34px;
  left: 50%;
  display: flex;
  align-items: center;
  gap: 1px;
  width: max-content;
  max-width: calc(100% - 16px);
  padding: 3px;
  border: 1px solid var(--_border);
  border-radius: calc(var(--_radius) + 3px);
  background: var(--_panel);
  box-shadow: 0 4px 18px rgb(0 0 0 / 0.16);
  overflow-x: auto;
  scrollbar-width: none;
  translate: -50%;
}
.sconce-editor {
  position: absolute;
  top: 0;
  left: 0;
  box-sizing: border-box;
  min-width: 90px;
  max-width: 100%;
  height: auto;
  margin: 0;
  padding: 6px;
  border: 0;
  border-radius: 4px;
  outline: 1px solid var(--_accent);
  background: var(--_background);
  resize: none;
  overflow: hidden;
  white-space: pre;
  field-sizing: content;
}
.sconce-editor::placeholder { color: var(--_muted); opacity: 1; }

.sconce-legend {
  position: absolute;
  inset: 0 auto 0 0;
  font-size: 12px;
  pointer-events: none;
  user-select: none;
  -webkit-user-select: none;
  container: sconce-legend / inline-size;
}
/* Rows that do not fit wrap into a column out of sight. */
.sconce-legend-pane { position: absolute; left: 6px; right: 6px; display: flex; flex-flow: column wrap; align-content: flex-start; column-gap: 100cqw; padding-top: 5px; overflow: hidden; }
.sconce-legend-row { display: flex; flex: none; align-items: center; width: fit-content; max-width: 100%; height: 20px; }
.sconce-legend-title, .sconce-legend-values {
  display: flex;
  align-items: center;
  gap: 5px;
  height: 100%;
  padding: 0 4px;
  background: color-mix(in srgb, var(--_background) 72%, transparent);
  white-space: nowrap;
}
.sconce-legend-title { --_action: 24px; position: relative; flex: none; border-radius: var(--_radius) 0 0 var(--_radius); }
.sconce-legend-values { flex-wrap: wrap; gap: 8px; line-height: 20px; min-width: 0; border-radius: 0 var(--_radius) var(--_radius) 0; font-variant-numeric: tabular-nums; overflow: hidden; }
/* Values that do not fit wrap out of sight. Without something before it the first one never would. */
.sconce-legend-values::before { content: ""; height: 100%; margin-inline-end: -8px; }
.sconce-legend-symbol { font-size: 13px; font-weight: 600; }
.sconce-legend-name { font-weight: 500; }
.sconce-legend-symbol, .sconce-legend-name { max-width: max(45cqw, 90px); overflow: hidden; text-overflow: ellipsis; }
.sconce-legend-params:empty { display: none; }
.sconce-legend-params, .sconce-letter { color: var(--_muted); }
.sconce-letter { margin-inline-end: 3px; }
.sconce-line { width: 10px; height: 3px; border-radius: 2px; }
.sconce-value { display: inline-block; flex: none; }
.sconce-spoken { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.sconce-legend-row[data-hidden] > .sconce-legend-title > :not(.sconce-legend-actions) { opacity: 0.5; }
.sconce-legend-row[data-hidden] > .sconce-legend-values { visibility: hidden; }
.sconce-legend-row:has(.sconce-legend-actions) > .sconce-legend-title { pointer-events: auto; }
.sconce-legend-actions {
  position: absolute;
  /* After the title, or over its end where the chart is too narrow for that. */
  left: min(100%, 100cqw - 12px - 3 * var(--_action));
  z-index: 1;
  display: flex;
  border-radius: var(--_radius);
  background: var(--_panel);
  box-shadow: 0 0 0 1px var(--_border);
  opacity: 0;
  pointer-events: none;
}
.sconce-legend-title:is(:hover, :focus-within) > .sconce-legend-actions { opacity: 1; pointer-events: auto; }
.sconce-legend-actions .sconce-button { min-width: var(--_action); height: 20px; padding: 0; }
.sconce-legend-actions .sconce-icon { width: 16px; height: 16px; }
@media (pointer: coarse) {
  .sconce-legend-row:has(.sconce-legend-actions) { height: 26px; }
  .sconce-legend-title { --_action: 38px; }
  .sconce-legend-row:has(.sconce-legend-actions) > .sconce-legend-values { line-height: 26px; }
  .sconce-legend-actions .sconce-button { height: 36px; }
  .sconce-legend-actions .sconce-icon { width: 20px; height: 20px; }
}
@container sconce-legend (max-width: 520px) { .sconce-change { display: none; } }
@container sconce-legend (max-width: 420px) { .sconce-price:not(.sconce-price-close) { display: none; } }

.sconce-status {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: safe center;
  gap: 8px;
  /* Below the row with the symbol. */
  padding: 26px 16px 4px;
  color: var(--_muted);
  font-size: 13px;
  text-align: center;
}
.sconce-status:empty { display: none; }
.sconce-status > strong { color: var(--_text); font-weight: 600; }
.sconce-status-detail { max-width: 48ch; overflow-wrap: anywhere; }
.sconce-status > button { color: var(--_text); background: var(--_panel); pointer-events: auto; }
/* Most data arrives before anyone could read this. */
.sconce-status[data-kind="loading"] { animation: sconce-appear 0s 0.25s both; }
.sconce-spinner {
  width: 20px;
  height: 20px;
  border: 2px solid var(--_border);
  border-top-color: var(--_muted);
  border-radius: 50%;
  animation: sconce-turn 0.8s linear infinite;
}
@keyframes sconce-appear { from { visibility: hidden; } }
@keyframes sconce-turn { to { rotate: 1turn; } }
@media (prefers-reduced-motion: reduce) { .sconce-spinner { animation: none; } }
`;
