import { DEFAULT_FONT, themeVariables } from "../view/theme";

/** Everything the interface draws itself, as opposed to the charts inside the workspace. */
const PARTS =
  ":is(.svechka-top-bar, .svechka-drawing-bar, .svechka-legend, .svechka-toolbar, .svechka-dialog, .svechka-panel)";

export const UI_STYLES = `
.svechka-ui {
  ${themeVariables}
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--_background);
  letter-spacing: normal;
  container: svechka-ui / inline-size;
}
.svechka-body { display: flex; flex: 1; min-height: 0; }
.svechka-stage { flex: 1; min-width: 0; min-height: 0; }

${PARTS}, ${PARTS} * { box-sizing: border-box; }
${PARTS} {
  --_radius: var(--svechka-radius, 6px);
  --_size: 30px;
  color: var(--_text);
  font: 400 13px/1.4 var(--svechka-font, ${DEFAULT_FONT});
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

.svechka-top-bar, .svechka-drawing-bar {
  display: flex;
  flex: none;
  align-items: center;
  background: var(--_panel);
  scrollbar-width: none;
}
.svechka-top-bar::-webkit-scrollbar, .svechka-drawing-bar::-webkit-scrollbar,
.svechka-toolbar::-webkit-scrollbar { display: none; }
.svechka-top-bar {
  min-height: 40px;
  padding: 0 4px;
  border-bottom: 1px solid var(--_border);
  overflow-x: auto;
  overscroll-behavior-x: contain;
}
.svechka-group { display: flex; flex: none; align-items: center; gap: 2px; }
.svechka-group:empty { display: none; }
.svechka-group + .svechka-group::before, .svechka-separator {
  content: "";
  flex: none;
  width: 1px;
  height: 18px;
  margin: 0 5px;
  background: var(--_border);
}
.svechka-far { margin-inline-start: auto; }
.svechka-group + .svechka-far::before { visibility: hidden; }
.svechka-drawing-bar {
  flex-direction: column;
  gap: 2px;
  width: calc(var(--_size) + 14px);
  padding: 6px 0;
  border-inline-end: 1px solid var(--_border);
  overflow-y: auto;
  overscroll-behavior-y: contain;
}
.svechka-drawing-bar .svechka-separator { width: 22px; height: 1px; margin: 5px 0; }

.svechka-button {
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
.svechka-button:not(.svechka-swatch, .svechka-palette-color):is(:hover, [aria-expanded="true"]) {
  background: color-mix(in srgb, var(--_text) 8%, transparent);
}
.svechka-button:is([aria-pressed="true"], [data-on]):not(.svechka-palette-color) {
  background: color-mix(in srgb, var(--_accent) 16%, transparent);
}
.svechka-button:is([aria-pressed="true"], [data-on]) > .svechka-icon { color: var(--_accent); }
.svechka-button:disabled { opacity: 0.35; background: none; cursor: default; }
${PARTS} :focus-visible, .svechka-dialog:focus-visible {
  outline: 2px solid var(--_accent);
  outline-offset: -2px;
}
.svechka-icon {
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
.svechka-symbol { max-width: 36cqw; font-weight: 600; overflow: hidden; text-overflow: ellipsis; }
.svechka-tools { display: contents; }
.svechka-quick { display: flex; gap: 1px; }
.svechka-quick .svechka-button { min-width: 0; padding: 0 7px; }
.svechka-quick .svechka-button[aria-pressed="true"] { font-weight: 600; }
.svechka-timeframe-menu { flex-direction: row-reverse; gap: 0; padding: 0 4px; min-width: 24px; }
.svechka-timeframe-menu:not([data-many]), .svechka-timeframe-menu:not([data-current]) > span { display: none; }

@container svechka-ui (max-width: 900px) {
  .svechka-quick, .svechka-wide-only { display: none; }
  .svechka-timeframe-menu:is([data-many], :not([data-many])), .svechka-timeframe-menu:not([data-current]) > span { display: inline-flex; }
}
@container svechka-ui (max-width: 560px) {
  .svechka-body { flex-direction: column-reverse; }
  .svechka-drawing-bar {
    flex-direction: row;
    width: auto;
    padding: 3px 4px;
    border-inline-end: 0;
    border-top: 1px solid var(--_border);
    overflow: auto hidden;
  }
  .svechka-drawing-bar .svechka-separator { width: 1px; height: 18px; margin: 0 5px; }
}

/* Menus */

.svechka-panel {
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
.svechka-panel > [role="group"] + [role="group"] {
  margin-top: 4px;
  padding-top: 4px;
  border-top: 1px solid var(--_border);
}
.svechka-menu-heading { padding: 4px 8px 2px; color: var(--_muted); font-size: 11px; }
.svechka-menu-item { display: flex; width: 100%; justify-content: flex-start; gap: 8px; padding: 0 8px; }
.svechka-menu-item:focus-visible { background: color-mix(in srgb, var(--_text) 8%, transparent); }
.svechka-menu-label { flex: 1; padding-inline-end: 16px; }
.svechka-check { width: 16px; height: 16px; color: var(--_accent); visibility: hidden; }
[aria-checked="true"] > .svechka-check { visibility: visible; }
.svechka-menu-tiles { display: grid; grid-template-columns: repeat(6, auto); gap: 2px; justify-content: start; }
.svechka-menu-tiles .svechka-menu-heading { grid-column: 1 / -1; }
.svechka-menu-tiles .svechka-menu-item { width: calc(var(--_size) + 4px); justify-content: center; padding: 0; }
.svechka-menu-tiles .svechka-icon { width: 24px; height: 24px; }
.svechka-menu-tiles [aria-checked="true"] {
  background: color-mix(in srgb, var(--_accent) 16%, transparent);
  color: var(--_accent);
}

/* Colors */

.svechka-swatch { padding: 0; }
.svechka-swatch-color, .svechka-palette-color::before {
  content: "";
  display: block;
  width: 20px;
  height: 20px;
  border-radius: 4px;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--_text) 22%, transparent);
}
.svechka-swatch:hover .svechka-swatch-color, .svechka-palette-color:hover::before {
  box-shadow: inset 0 0 0 1px var(--_text);
}
.svechka-color-panel { padding: 8px; width: 232px; }
.svechka-palette { display: grid; grid-template-columns: repeat(auto-fill, minmax(28px, 1fr)); gap: 2px; margin-bottom: 4px; }
.svechka-palette-color { min-width: 0; height: 28px; padding: 0; }
.svechka-palette-color::before { background: var(--_color); }
.svechka-palette-color[aria-pressed="true"]::before { outline: 2px solid var(--_text); outline-offset: 2px; }
.svechka-color-input { width: 40px; height: 24px; margin: 0; margin-inline-start: auto; padding: 0; border: 0; background: none; cursor: pointer; }

/* Dialogs */

.svechka-dialog {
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
.svechka-dialog[open] { display: flex; flex-direction: column; }
.svechka-dialog::backdrop { background: rgb(0 0 0 / 0.36); }
.svechka-live::backdrop { background: none; }
/* Beside the bars that a setting changes most visibly. The header moves it elsewhere. */
@media (min-width: 720px) { .svechka-live { margin-inline-end: 88px; } }
.svechka-dialog-header {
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
.svechka-dialog-title { flex: 1; margin: 0; font: inherit; font-size: 14px; font-weight: 600; }
.svechka-settings { display: flex; flex-direction: column; min-height: 0; margin: 0; }
.svechka-dialog-body { padding: 0 16px 12px; overflow: hidden auto; overscroll-behavior: contain; }
.svechka-section { margin: 14px 0 4px; font: inherit; font-size: 11px; font-weight: 600; color: var(--_muted); }
.svechka-section:first-child { margin-top: 2px; }
.svechka-row { display: flex; align-items: center; gap: 8px; min-height: calc(var(--_size) + 4px); }
.svechka-row-label { display: flex; flex: 1; align-items: center; gap: 8px; min-width: 0; overflow-wrap: anywhere; }
.svechka-row output { width: 38px; color: var(--_muted); font-variant-numeric: tabular-nums; text-align: end; }
.svechka-input {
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
.svechka-input:hover { border-color: var(--_muted); }
.svechka-number { width: 84px; }
.svechka-textarea { height: auto; min-height: 28px; max-height: 120px; padding: 4px 8px; resize: vertical; field-sizing: content; }
.svechka-checkbox { width: 16px; height: 16px; margin: 0; flex: none; cursor: pointer; }
.svechka-range { flex: 1; min-width: 60px; max-width: 136px; margin: 0; cursor: pointer; }
.svechka-plot-row { flex-wrap: wrap; gap: 6px; }
.svechka-plot-row .svechka-row-label { min-width: 90px; cursor: pointer; }
.svechka-plot-row .svechka-number { width: 60px; }
.svechka-plot-row select.svechka-input { width: 104px; }
@media (pointer: coarse) {
  .svechka-input { min-height: 36px; font-size: 16px; }
  .svechka-input:not(.svechka-textarea) { height: 36px; }
  .svechka-plot-row .svechka-number { width: 52px; }
  .svechka-plot-row select.svechka-input { width: 114px; padding: 0 4px; }
  .svechka-plot-row .svechka-row-label { min-width: 88px; }
  .svechka-checkbox { width: 22px; height: 22px; }
}
.svechka-dialog-footer {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 16px;
  border-top: 1px solid var(--_border);
}
.svechka-primary, .svechka-secondary {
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
.svechka-secondary:hover { background: color-mix(in srgb, var(--_text) 8%, transparent); }
.svechka-primary { min-width: 72px; border-color: transparent; background: var(--_text); color: var(--_panel); font-weight: 600; }
.svechka-primary:hover { background: color-mix(in srgb, var(--_text) 86%, var(--_panel)); }
.svechka-primary:focus-visible { outline-offset: 2px; }
.svechka-reset { margin-inline-end: auto; padding: 0; border-color: transparent; color: var(--_muted); }
.svechka-reset:hover { background: none; color: var(--_text); }
.svechka-message { margin: 0; padding: 0 16px 16px; overflow-wrap: anywhere; }

.svechka-search { height: min(480px, calc(100dvh - 16px)); }
.svechka-search-box { display: flex; flex: none; align-items: center; gap: 8px; margin: 0 16px 8px; padding: 0 10px; border: 1px solid var(--_border); border-radius: var(--_radius); background: var(--_background); }
.svechka-search-box:focus-within { border-color: var(--_accent); }
.svechka-search-box .svechka-icon { color: var(--_muted); }
.svechka-search-input { flex: 1; min-width: 0; height: 34px; margin: 0; padding: 0; border: 0; outline: 0; background: none; color: inherit; font: inherit; }
.svechka-search-box .svechka-search-input:focus-visible { outline: 0; }
.svechka-search-input::placeholder { color: var(--_muted); opacity: 1; }
@media (pointer: coarse) { .svechka-search-input { height: 40px; font-size: 16px; } }
.svechka-results { flex: 1; min-height: 0; padding: 0 8px; overflow: hidden auto; overscroll-behavior: contain; }
.svechka-result {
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
.svechka-result:is(:hover, :focus-visible),
.svechka-search-box:focus-within + .svechka-results:not(:hover) > .svechka-result:first-child {
  background: color-mix(in srgb, var(--_text) 8%, transparent);
}
.svechka-result-title { min-width: 0; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.svechka-result-detail { flex: 1 1.5 auto; min-width: 48px; color: var(--_muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.svechka-result-hint { margin-inline-start: auto; color: var(--_muted); font-size: 11px; white-space: nowrap; }
.svechka-result-badge { min-width: 24px; font-size: 12px; font-variant-numeric: tabular-nums; text-align: end; white-space: nowrap; }
.svechka-result-badge:empty { min-width: 0; }
.svechka-result-title + .svechka-result-badge { margin-inline-start: auto; }
.svechka-search-note { flex: none; min-height: 34px; margin: 0; padding: 8px 16px; color: var(--_muted); font-size: 12px; }

/* Over the chart */

.svechka-toolbar {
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
.svechka-editor {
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
.svechka-editor::placeholder { color: var(--_muted); opacity: 1; }

.svechka-legend {
  position: absolute;
  inset: 0 auto 0 0;
  font-size: 12px;
  pointer-events: none;
  user-select: none;
  -webkit-user-select: none;
  container: svechka-legend / inline-size;
}
/* Rows that do not fit wrap into a column out of sight. Tab must not scroll to them. */
.svechka-legend-pane { position: absolute; left: 6px; right: 6px; display: flex; flex-flow: column wrap; align-content: flex-start; column-gap: 100cqw; padding-top: 5px; overflow: clip; }
.svechka-legend-row { display: flex; flex: none; align-items: center; width: fit-content; max-width: 100%; height: 20px; }
.svechka-legend-title, .svechka-legend-values {
  display: flex;
  align-items: center;
  gap: 5px;
  height: 100%;
  padding: 0 4px;
  background: color-mix(in srgb, var(--_background) 72%, transparent);
  white-space: nowrap;
}
.svechka-legend-title { --_action: 24px; position: relative; flex: none; border-radius: var(--_radius) 0 0 var(--_radius); }
.svechka-legend-values { flex-wrap: wrap; gap: 8px; line-height: 20px; min-width: 0; border-radius: 0 var(--_radius) var(--_radius) 0; font-variant-numeric: tabular-nums; overflow: hidden; }
/* Values that do not fit wrap out of sight. Without something before it the first one never would. */
.svechka-legend-values::before { content: ""; height: 100%; margin-inline-end: -8px; }
.svechka-legend-symbol { font-size: 13px; font-weight: 600; }
.svechka-legend-name { font-weight: 500; }
.svechka-legend-symbol, .svechka-legend-name { max-width: max(45cqw, 90px); overflow: hidden; text-overflow: ellipsis; }
.svechka-legend-params:empty { display: none; }
.svechka-legend-params, .svechka-letter { color: var(--_muted); }
.svechka-letter { margin-inline-end: 3px; }
.svechka-line { width: 10px; height: 3px; border-radius: 2px; }
.svechka-value { display: inline-block; flex: none; }
.svechka-spoken { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.svechka-legend-row[data-hidden] > .svechka-legend-title > :not(.svechka-legend-actions) { opacity: 0.5; }
.svechka-legend-row[data-hidden] > .svechka-legend-values { visibility: hidden; }
.svechka-legend-row:has(.svechka-legend-actions) > .svechka-legend-title { pointer-events: auto; }
.svechka-legend-actions {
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
.svechka-legend-title:is(:hover, :focus-within) > .svechka-legend-actions { opacity: 1; pointer-events: auto; }
.svechka-legend-actions .svechka-button { min-width: var(--_action); height: 20px; padding: 0; }
.svechka-legend-actions .svechka-icon { width: 16px; height: 16px; }
@media (pointer: coarse) {
  .svechka-legend-row:has(.svechka-legend-actions) { height: 26px; }
  .svechka-legend-title { --_action: 38px; }
  .svechka-legend-row:has(.svechka-legend-actions) > .svechka-legend-values { line-height: 26px; }
  .svechka-legend-actions .svechka-button { height: 36px; }
  .svechka-legend-actions .svechka-icon { width: 20px; height: 20px; }
}
@container svechka-legend (max-width: 520px) { .svechka-change { display: none; } }
@container svechka-legend (max-width: 420px) { .svechka-price:not(.svechka-price-close) { display: none; } }

.svechka-status {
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
.svechka-status:empty { display: none; }
.svechka-status > strong { color: var(--_text); font-weight: 600; }
.svechka-status-detail { max-width: 48ch; overflow-wrap: anywhere; }
.svechka-status > button { color: var(--_text); background: var(--_panel); pointer-events: auto; }
/* Most data arrives before anyone could read this. */
.svechka-status[data-kind="loading"] { animation: svechka-appear 0s 0.25s both; }
.svechka-spinner {
  width: 20px;
  height: 20px;
  border: 2px solid var(--_border);
  border-top-color: var(--_muted);
  border-radius: 50%;
  animation: svechka-turn 0.8s linear infinite;
}
@keyframes svechka-appear { from { visibility: hidden; } }
@keyframes svechka-turn { to { rotate: 1turn; } }
@media (prefers-reduced-motion: reduce) { .svechka-spinner { animation: none; } }
`;
