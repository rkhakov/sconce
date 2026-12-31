import { DEFAULT_FONT, themeVariables } from "./view/theme";

const CORE = `
.svechka {
  ${themeVariables}
  position: relative;
  width: 100%;
  height: 100%;
  overflow: clip;
  background: var(--_background);
  color: var(--_text);
  letter-spacing: normal;
  font-family: var(--svechka-font, ${DEFAULT_FONT});
}
.svechka-surface {
  position: absolute;
  inset: 0;
  direction: ltr;
  outline: none;
  touch-action: pan-y;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
.svechka-surface[data-placing] { touch-action: none; }
.svechka-surface:focus-visible::after {
  content: "";
  position: absolute;
  inset: 0;
  box-shadow: inset 0 0 0 2px var(--_accent);
  pointer-events: none;
}
.svechka-surface canvas { position: absolute; top: 0; left: 0; }
.svechka-probe { display: none; }
`;

const sheets = new WeakMap<Document, Map<string, CSSStyleSheet>>();

/**
 * Adds a stylesheet to the document or shadow root that holds `element`, once. Constructed sheets
 * are allowed under a strict Content-Security-Policy, where injected `<style>` tags are not.
 */
export const adoptStyles = (element: Element, css: string): void => {
  const node = element.getRootNode();
  const root = node instanceof ShadowRoot ? node : element.ownerDocument;
  if (!("adoptedStyleSheets" in root)) {
    // jsdom
    const style = element.ownerDocument.createElement("style");
    style.textContent = css;
    element.append(style);
    return;
  }
  const document = element.ownerDocument;
  let known = sheets.get(document);
  if (!known) sheets.set(document, (known = new Map()));
  let sheet = known.get(css);
  if (!sheet) {
    sheet = new (document.defaultView ?? window).CSSStyleSheet();
    sheet.replaceSync(css);
    known.set(css, sheet);
  }
  if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets.push(sheet);
};

export const adoptCoreStyles = (element: Element): void => adoptStyles(element, CORE);
