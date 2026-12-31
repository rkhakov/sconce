import { chartTypeRegistry } from "../chart-types/registry";
import type { Chart } from "../chart/chart";
import { indicatorRegistry } from "../indicators/manager";
import { LAYOUT_IDS, LAYOUTS, type ChartLayout, type LayoutId } from "../layout/layout";
import { StateError } from "../state/parse";
import type { ScaleMode, SymbolInfo, Timeframe } from "../types";
import { openMessage } from "./dialog";
import { button, el, setDisabled, setIcon, setLabel, setPressed, setText } from "./dom";
import { ICONS } from "./icons";
import type { Translate } from "./messages";
import { attachMenu, type MenuSection } from "./panel";
import { openSearch, type SearchResult } from "./search";
import { openChartTypeSettings } from "./settings";
import { offeredTimeframes, timeframeGroup, timeframeText } from "./timeframes";
import { TOP_BAR_ITEMS, type TopBarItem, type WorkspaceOptions } from "./types";

interface BarContext {
  /** The whole workspace; fills the screen in fullscreen mode. */
  root: HTMLElement;
  layout: ChartLayout;
  options: WorkspaceOptions;
  t: Translate;
}

interface Item {
  elements: readonly HTMLElement[];
  refresh?: (chart: Chart) => void;
}

const download = (href: string, name: string): void =>
  el("a", { href, download: name.replaceAll(/[^\p{L}\p{N}._-]+/gu, "-") }).click();

const symbolItem = ({ layout, t }: BarContext): Item => {
  const text = el("span", { class: "svechka-symbol" });
  const open = button({ label: t("Change symbol"), text, icon: ICONS.search });
  open.addEventListener("click", () => {
    const { active: chart } = layout;
    const { feed } = chart;
    const result = ({ symbol, name, type, exchange }: SymbolInfo): SearchResult => ({
      title: symbol,
      detail: name,
      hint: [exchange, type && t(type)].filter(Boolean).join(" · "),
      pick: () => {
        chart.setMarket({ symbol });
        return null;
      },
    });
    openSearch({
      host: chart.element,
      t,
      title: t("Symbol"),
      placeholder: feed?.searchSymbols ? t("Search symbols") : t("Type a symbol"),
      delay: feed?.searchSymbols ? 200 : 0,
      find: async (query) => {
        if (feed?.searchSymbols) return (await feed.searchSymbols(query)).map(result);
        return query ? [result({ symbol: query })] : [];
      },
    });
  });
  return {
    elements: [open],
    refresh: ({ symbol }) => {
      setText(text, symbol || t("Symbol"));
      setLabel(open, symbol ? t("Change symbol: {symbol}", { symbol }) : t("Change symbol"));
    },
  };
};

/** Shown as buttons when a symbol has more timeframes than fit. The rest is in the menu. */
const QUICK_TIMEFRAMES: readonly Timeframe[] = ["1m", "5m", "15m", "1h", "4h", "1d", "1w"];
const QUICK_LIMIT = 8;

const timeframeItem = ({ layout, options, t }: BarContext): Item => {
  const quick = el("div", { class: "svechka-quick", role: "group", "aria-label": t("Timeframe") });
  const text = el("span");
  const more = button({ label: t("Timeframe"), text, icon: ICONS.chevron });
  more.classList.add("svechka-timeframe-menu");
  const pick = (timeframe: Timeframe) => layout.active.setMarket({ timeframe });
  attachMenu(more, () => {
    const chart = layout.active;
    const groups = new Map<string, Timeframe[]>();
    for (const timeframe of offeredTimeframes(chart, options.timeframes)) {
      const name = timeframeGroup(t, timeframe);
      groups.set(name, [...(groups.get(name) ?? []), timeframe]);
    }
    return [...groups].map(([heading, list]) => ({
      kind: "choices",
      heading,
      items: list.map((timeframe) => ({
        label: timeframeText(t, timeframe),
        checked: timeframe === chart.timeframe,
        run: () => pick(timeframe),
      })),
    }));
  });
  let shown = "";
  let buttons: { timeframe: Timeframe; element: HTMLElement }[] = [];
  return {
    elements: [quick, more],
    refresh: (chart) => {
      const offered = offeredTimeframes(chart, options.timeframes);
      const many = offered.length > QUICK_LIMIT;
      const row = many ? offered.filter((one) => QUICK_TIMEFRAMES.includes(one)) : offered;
      if (shown !== row.join()) {
        shown = row.join();
        buttons = row.map((timeframe) => {
          const label = timeframeText(t, timeframe);
          const element = button({ label, text: label, click: () => pick(timeframe) });
          return { timeframe, element };
        });
        quick.replaceChildren(...buttons.map(({ element }) => element));
      }
      for (const { timeframe, element } of buttons)
        setPressed(element, timeframe === chart.timeframe);
      const current = timeframeText(t, chart.timeframe);
      setText(text, current);
      setLabel(more, t("Timeframe: {timeframe}", { timeframe: current }));
      more.toggleAttribute("data-many", many);
      more.toggleAttribute("data-current", !row.includes(chart.timeframe));
      more.disabled = offered.length === 1;
    },
  };
};

/** The chart paints candles when a saved state asks for a type that is not registered. */
const paintedType = ({ settings }: Chart) =>
  chartTypeRegistry.get(settings.chartType) ?? chartTypeRegistry.get("candles")!;

const chartTypeItem = ({ layout, t }: BarContext): Item => {
  const open = button({ label: t("Chart type"), icon: ICONS.chevron });
  attachMenu(open, () => {
    const chart = layout.active;
    const current = paintedType(chart);
    const types: MenuSection = {
      kind: "choices",
      items: chartTypeRegistry.list().map(({ type, name, icon }) => ({
        label: t(name),
        icon,
        checked: type === current.type,
        run: () => chart.setOptions({ chartType: type }),
      })),
    };
    if (!Object.keys(current.options).length) return [types];
    const settings = {
      label: t("{name}: settings", { name: t(current.name) }),
      icon: ICONS.settings,
      run: () => openChartTypeSettings(chart, current.type, t),
    };
    return [types, { kind: "actions", items: [settings] }];
  });
  return {
    elements: [open],
    refresh: (chart) => {
      const { name, icon } = paintedType(chart);
      setIcon(open, icon);
      setLabel(open, t("Chart type: {name}", { name: t(name) }));
    },
  };
};

const indicatorsItem = ({ layout, t }: BarContext): Item => {
  // Few people type the dots of ё.
  const searchable = (text: string) => text.toLowerCase().replaceAll("ё", "е");
  const text = el("span", { class: "svechka-wide-only" }, t("Indicators"));
  const open = button({ label: t("Indicators"), text, icon: ICONS.indicators });
  open.addEventListener("click", () => {
    const { active: chart } = layout;
    const all = indicatorRegistry.list().map(({ type, name, shortName, placement }) => ({
      names: [name, shortName, t(name), t(shortName)].map(searchable),
      result: {
        title: t(name),
        detail: t(shortName) === t(name) ? "" : t(shortName),
        hint: placement === "pane" ? t("Own pane") : "",
        badge: () => {
          const count = chart.indicators.list.filter((one) => one.type === type).length;
          return count ? `× ${count}` : "";
        },
        pick: () => {
          chart.indicators.add(type);
          return t("Added: {name}", { name: t(name) });
        },
      },
    }));
    openSearch({
      host: chart.element,
      t,
      title: t("Indicators"),
      placeholder: t("Search indicators"),
      delay: 0,
      find: (query) => {
        const typed = searchable(query);
        const words = typed.split(/\s+/);
        const isExact = ({ names }: { names: string[] }) => Number(names.includes(typed));
        return (
          all
            .filter(({ names }) => words.every((word) => names.join(" ").includes(word)))
            // Volume before Volume Weighted Average Price.
            .sort((a, b) => isExact(b) - isExact(a))
            .map(({ result }) => result)
        );
      },
    });
  });
  return { elements: [open] };
};

const scaleItem = ({ layout, t }: BarContext): Item => {
  const open = button({ label: t("Price scale"), icon: ICONS.scale });
  const names = (): Record<ScaleMode, string> => ({
    linear: t("Linear"),
    log: t("Logarithmic"),
    percent: t("Percent"),
    indexed: t("Indexed to 100"),
  });
  attachMenu(open, () => {
    const chart = layout.active;
    return [
      {
        kind: "choices",
        items: (Object.entries(names()) as [ScaleMode, string][]).map(([scaleMode, label]) => ({
          label,
          checked: chart.settings.scaleMode === scaleMode,
          run: () => chart.setOptions({ scaleMode }),
        })),
      },
      {
        kind: "actions",
        items: [{ label: t("Reset scale"), icon: ICONS.retry, run: () => chart.resetPriceScale() }],
      },
    ];
  });
  return {
    elements: [open],
    refresh: ({ settings: { scaleMode } }) => {
      open.toggleAttribute("data-on", scaleMode !== "linear");
      setLabel(open, t("Price scale: {mode}", { mode: names()[scaleMode] }));
    },
  };
};

const historyItem = ({ layout, t }: BarContext): Item => {
  const undo = button({
    label: t("Undo"),
    icon: ICONS.undo,
    click: () => layout.active.history.undo(),
  });
  const redo = button({
    label: t("Redo"),
    icon: ICONS.redo,
    click: () => layout.active.history.redo(),
  });
  return {
    elements: [undo, redo],
    refresh: (chart) => {
      setDisabled(undo, !chart.history.canUndo, chart);
      setDisabled(redo, !chart.history.canRedo, chart);
    },
  };
};

/** A picture of a grid, made from its rows of cell letters. */
const layoutIcon = (layout: LayoutId): string => {
  const rows = LAYOUTS[layout].map((row) => row.split(" "));
  const [width, height] = [18 / rows[0]!.length, 16 / rows.length];
  const lines: string[] = [];
  rows.forEach((row, y) =>
    row.forEach((cell, x) => {
      const [left, top] = [3 + x * width, 4 + y * height];
      if (row[x + 1] && row[x + 1] !== cell) lines.push(`M${left + width} ${top}v${height}`);
      if (rows[y + 1] && rows[y + 1]![x] !== cell) lines.push(`M${left} ${top + height}h${width}`);
    }),
  );
  return `<path d="M3 4h18v16H3z${lines.join("")}"/>`;
};

/** By number of charts, which the ids begin with. */
const GRIDS = [...LAYOUT_IDS].sort((a, b) => parseInt(a) - parseInt(b));

const layoutItem = ({ layout, t }: BarContext): Item => {
  const names = (): Record<LayoutId, string> => ({
    "1": t("One chart"),
    "2h": t("Two side by side"),
    "2v": t("Two stacked"),
    "3h": t("Three side by side"),
    "3v": t("Three stacked"),
    "3l": t("One on the left, two on the right"),
    "3t": t("One on top, two below"),
    "4": t("Four charts"),
    "6": t("Six charts"),
    "8": t("Eight charts"),
    "9": t("Nine charts"),
  });
  const open = button({ label: t("Layout"), icon: layoutIcon("1") });
  attachMenu(open, () => {
    const grids: MenuSection = {
      kind: "tiles",
      heading: t("Layout"),
      items: GRIDS.map((id) => ({
        label: names()[id],
        icon: layoutIcon(id),
        checked: id === layout.layout,
        run: () => layout.setLayout(id),
      })),
    };
    if (layout.layout === "1") return [grids];
    const syncs = [
      ["crosshair", t("Crosshair")],
      ["time", t("Time range")],
      ["symbol", t("Symbol")],
      ["timeframe", t("Timeframe")],
    ] as const;
    return [
      grids,
      {
        kind: "switches",
        heading: t("Keep in sync"),
        items: syncs.map(([key, label]) => ({
          label,
          checked: layout.sync[key],
          run: () => layout.setSync({ [key]: !layout.sync[key] }),
        })),
      },
      {
        kind: "actions",
        items: [
          layout.maximized
            ? { label: t("Show all charts"), icon: ICONS.shrink, run: () => layout.maximize(null) }
            : {
                label: t("Maximize this chart"),
                icon: ICONS.expand,
                run: () => layout.maximize(layout.active),
              },
        ],
      },
    ];
  });
  return {
    elements: [open],
    refresh: () => {
      setIcon(open, layoutIcon(layout.layout));
      setLabel(open, t("Layout: {name}", { name: names()[layout.layout] }));
      open.toggleAttribute("data-on", layout.maximized);
    },
  };
};

const stateItem = ({ layout, root, t }: BarContext): Item => {
  const exportState = () => {
    const json = JSON.stringify(layout.getState(), null, 2);
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    download(url, "svechka-charts.json");
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const importState = async (file: File) => {
    try {
      layout.setState(JSON.parse(await file.text()));
    } catch (error) {
      const known = error instanceof StateError || error instanceof SyntaxError;
      if (!known) throw error;
      const reason =
        error instanceof SyntaxError
          ? t("It is not a JSON file.")
          : t("Its charts could not be read: {reason}", { reason: (error as Error).message });
      openMessage(root, t, t("This file could not be opened"), reason);
    }
  };
  const open = button({ label: t("Charts as a file"), icon: ICONS.file });
  attachMenu(open, () => [
    {
      kind: "actions",
      items: [
        { label: t("Save to a file"), icon: ICONS.download, run: exportState },
        {
          label: t("Open a file"),
          icon: ICONS.upload,
          run: () => {
            const input = el("input", {
              type: "file",
              accept: ".json,application/json",
              change: () => {
                const file = input.files?.[0];
                if (file) void importState(file);
              },
            });
            input.click();
          },
        },
      ],
    },
  ]);
  return { elements: [open] };
};

/** The chart with its symbol written on it, since the legend is not part of the canvas. */
const saveScreenshot = (chart: Chart, t: Translate): void => {
  const image = chart.screenshot();
  const canvas = image.getContext("2d")!;
  const ratio = image.width / chart.element.clientWidth;
  const name = `${chart.symbol} ${timeframeText(t, chart.timeframe)}`;
  canvas.font = `600 ${14 * ratio}px ${chart.theme.font}`;
  canvas.fillStyle = chart.theme.text;
  canvas.textBaseline = "top";
  canvas.fillText(name, 10 * ratio, 10 * ratio);
  const day = new Date().toISOString().slice(0, 10);
  download(image.toDataURL("image/png"), `${chart.symbol}-${chart.timeframe}-${day}.png`);
};

const screenshotItem = ({ layout, t }: BarContext): Item => ({
  elements: [
    button({
      label: t("Save as an image"),
      icon: ICONS.camera,
      click: () => saveScreenshot(layout.active, t),
    }),
  ],
});

const fullscreenItem = ({ root, t }: BarContext): Item => {
  // iPhones have no fullscreen for pages.
  if (!document.fullscreenEnabled) return { elements: [] };
  const isFull = () => root.matches(":fullscreen");
  const toggle = button({
    label: t("Fullscreen"),
    icon: ICONS.expand,
    click: () => void (isFull() ? document.exitFullscreen() : root.requestFullscreen()),
  });
  root.addEventListener("fullscreenchange", () => {
    setIcon(toggle, isFull() ? ICONS.shrink : ICONS.expand);
    setLabel(toggle, isFull() ? t("Leave fullscreen") : t("Fullscreen"));
  });
  return { elements: [toggle] };
};

const ITEMS: Record<TopBarItem, (context: BarContext) => Item> = {
  symbol: symbolItem,
  timeframe: timeframeItem,
  chartType: chartTypeItem,
  indicators: indicatorsItem,
  scale: scaleItem,
  history: historyItem,
  layout: layoutItem,
  state: stateItem,
  screenshot: screenshotItem,
  fullscreen: fullscreenItem,
};

/** Items about the page rather than the chart. At the end of the bar they move to its far side. */
const PAGE_ITEMS: readonly TopBarItem[] = ["layout", "state", "screenshot", "fullscreen"];

export const createTopBar = (context: BarContext) => {
  const { options, layout, t } = context;
  const names = options.topBar || TOP_BAR_ITEMS;
  const items = names.map((name) => ITEMS[name](context));
  const lastChartItem = names.findLastIndex((name) => !PAGE_ITEMS.includes(name));
  const element = el(
    "div",
    { class: "svechka-top-bar", role: "group", "aria-label": t("Chart controls") },
    ...items.map(({ elements }, i) =>
      el(
        "div",
        { class: i === lastChartItem + 1 ? "svechka-group svechka-far" : "svechka-group" },
        ...elements,
      ),
    ),
  );
  return {
    element,
    refresh: () => {
      for (const item of items) item.refresh?.(layout.active);
    },
  };
};
