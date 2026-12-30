import { afterEach, beforeEach } from "vitest";
import { Chart } from "../src/chart/chart";
import type { ChartOptions } from "../src/chart/options";

/** Size of every element. Set it before a chart is made, or call `resized` afterwards. */
export const size = { width: 856, height: 426 };

let observers: (() => void)[] = [];
export const resized = (width: number, height: number): void => {
  Object.assign(size, { width, height });
  for (const notify of observers) notify();
};

const charts: Chart[] = [];
export const makeChart = (options: ChartOptions = {}): Chart => {
  const chart = new Chart(document.body, { symbol: "BTC", timeframe: "1h", ...options });
  charts.push(chart);
  return chart;
};

/** Adds what a chart needs and jsdom lacks. Nothing is painted. */
export const useDom = (): void => {
  beforeEach(() => {
    Object.assign(size, { width: 856, height: 426 });
    observers = [];
    globalThis.ResizeObserver = class {
      constructor(callback: ResizeObserverCallback) {
        observers.push(() => callback([], this));
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    window.matchMedia = (() => new EventTarget()) as unknown as typeof window.matchMedia;
    HTMLCanvasElement.prototype.getContext = () => null;
    for (const [property, key] of [
      ["clientWidth", "width"],
      ["clientHeight", "height"],
    ] as const)
      Object.defineProperty(HTMLElement.prototype, property, {
        configurable: true,
        get: () => size[key],
      });
  });
  afterEach(() => {
    for (const chart of charts.splice(0)) chart.destroy();
  });
};
