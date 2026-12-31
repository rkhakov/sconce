/// <reference types="vite/client" />
import { Chart, registerChartType, type BarInput, type LayoutState } from "svechka";
import { ru, Workspace } from "svechka/ui";
import { demoBars, demoFeed } from "../examples/shared/demo-feed";
import readme from "../README.md?raw";
import { wax } from "./wax";

registerChartType(wax);

const byId = (id: string) => document.getElementById(id)!;

/** Runs `change` with the value of the chosen radio button, now and after each choice. */
const onChoice = (group: string, change: (value: string) => void) => {
  const element = byId(group);
  const read = () => change(element.querySelector<HTMLInputElement>("input:checked")!.value);
  element.addEventListener("change", read);
  read();
};

/* The first picture: a made-up stock that ends higher than it began. */

const DAY = 86_400_000;
const today = Math.floor(Date.now() / DAY) * DAY;
const closes = [
  54, 52, 57, 62, 59, 56, 61, 67, 72, 69, 66, 62, 59, 64, 70, 68, 74, 80, 85, 82, 78, 75, 79, 86,
  92, 89, 95, 101, 98, 94, 91, 96, 103, 109, 106, 113,
];
const story: BarInput[] = closes.map((close, i) => {
  const open = closes[i - 1] ?? 50;
  return {
    time: today - (closes.length - 1 - i) * DAY,
    open,
    close,
    high: Math.max(open, close) + 0.8 + ((i * 7) % 5) * 0.45,
    low: Math.min(open, close) - 0.8 - ((i * 3) % 5) * 0.45,
  };
});

const heroElement = byId("hero-chart");
const hero = new Chart(heroElement, {
  symbol: "WAX",
  timeframe: "1d",
  chartType: "wax",
  data: story,
  grid: false,
  lastPriceLine: false,
  wheelZoom: false,
  locale: "en",
});
const showStory = () => {
  const shown = Math.min(story.length, Math.max(9, Math.floor(heroElement.clientWidth / 46)));
  hero.setVisibleRange({ from: story.at(-shown)!.time, to: today });
};
showStory();
addEventListener("resize", showStory);

const calm = matchMedia("(prefers-reduced-motion: reduce)");
let heroVisible = true;
new IntersectionObserver(([entry]) => (heroVisible = entry!.isIntersecting)).observe(heroElement);
setInterval(() => {
  if (heroVisible && !calm.matches && !document.hidden)
    hero.setChartTypeOptions("wax", { wind: (performance.now() / 2600) % 1 });
}, 50);

/* The workspace, its themes and its languages. */

const THEMES: Record<string, string> = {
  light: "color-scheme: light;",
  dark: "color-scheme: dark;",
  matchbox: `color-scheme: light;
--svechka-background: #ffc629;
--svechka-panel: #ffd65c;
--svechka-text: #1f1a10;
--svechka-muted: #5e4a10;
--svechka-grid: #f2b81a;
--svechka-border: #d99f0c;
--svechka-up: #00695d;
--svechka-down: #c9301f;
--svechka-accent: #1d4fa8;`,
  blueprint: `color-scheme: dark;
--svechka-background: #12408c;
--svechka-panel: #0d3272;
--svechka-text: #ffffff;
--svechka-muted: #b4cbf2;
--svechka-grid: #1d4c9b;
--svechka-border: #3a67b4;
--svechka-up: #ffffff;
--svechka-down: #7fb0ff;
--svechka-accent: #ffd65c;`,
};

const workspaceElement = byId("workspace");
let workspace: Workspace | undefined;

onChoice("language", (language) => {
  const state: LayoutState | undefined = workspace?.layout.getState();
  workspace?.destroy();
  workspace = new Workspace(workspaceElement, {
    ...(language === "ru" && { messages: ru }),
    chart: {
      feed: demoFeed,
      symbol: "BTCUSDT",
      timeframe: "1h",
      locale: language,
      wheelZoom: false,
      indicators: ["volume", "ema", { type: "ema", params: { length: 50 } }, "rsi"],
    },
  });
  if (state) {
    workspace.layout.setState(state);
    return;
  }
  const bars = demoBars("BTCUSDT", "1h", 90);
  const low = bars.reduce((best, bar) => (bar.low < best.low ? bar : best));
  const high = bars.reduce((best, bar) => (bar.high > best.high ? bar : best));
  workspace.layout.active.drawings.add({
    type: "fibRetracement",
    points: [
      { time: low.time, price: low.low },
      { time: high.time, price: high.high },
    ],
  });
});

onChoice("theme", (theme) => {
  const css = THEMES[theme]!;
  workspaceElement.style.cssText = css;
  byId("theme-css").textContent = `.my-chart {\n${css.replace(/^/gm, "  ")}\n}`;
  for (const chart of workspace!.layout.charts) chart.refreshTheme();
});

/* One chart of each type. They share the crosshair. */

const types = [...document.querySelectorAll<HTMLElement>("[data-chart-type]")].map(
  (container) =>
    new Chart(container, {
      symbol: "WAX",
      timeframe: "1d",
      chartType: container.dataset.chartType!,
      data: story,
      wheelZoom: false,
      locale: "en",
    }),
);
for (const chart of types) {
  // The flames need room.
  if (chart.settings.chartType === "wax")
    chart.setVisibleRange({ from: story.at(-12)!.time, to: today });
  else chart.fit();
  chart.on("crosshair", (at) => {
    // A price of null is a crosshair that another chart set here.
    if (at?.price === null) return;
    for (const other of types) if (other !== chart) other.setCrosshair(at && { time: at.time });
  });
}

/* Code from the README, whose TypeScript a test compiles. */

const tokens =
  /(?<string>"[^"]*"|`[^`]*`)|(?<keyword>\b(?:import|from|const|let|new|export|await|type)\b)|(?<tag><\/?[\w-]+)/g;

onChoice("framework", (heading) => {
  const source = readme.split(`### ${heading}\n`)[1]!.match(/```\w+\n([\s\S]*?)```/)![1]!;
  const parts: (string | Node)[] = [];
  let end = 0;
  for (const { 0: text, index, groups } of source.matchAll(tokens)) {
    const span = document.createElement("span");
    span.className = Object.keys(groups!).find((kind) => groups![kind])!;
    span.textContent = text;
    parts.push(source.slice(end, index), span);
    end = index + text.length;
  }
  byId("code").replaceChildren(...parts, source.slice(end));
});

const copy = byId("copy");
copy.addEventListener("click", async () => {
  await navigator.clipboard.writeText("npm install svechka");
  copy.textContent = "Copied";
  setTimeout(() => (copy.textContent = "Copy"), 1500);
});
