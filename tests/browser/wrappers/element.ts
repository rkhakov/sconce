import "svechka/element";
import { start } from "./page";

const element = document.querySelector("svechka-chart")!;
element.feed = start.feed;
element.options = { chart: { indicators: start.indicators! } };
element.addEventListener("ready", () => {
  window.workspace = element.workspace;
  window.chart = element.workspace!.layout.active;
});
window.change = ({ symbol, theme }) => {
  if (theme) element.setAttribute("theme", theme);
  if (symbol) element.setAttribute("symbol", symbol);
};
