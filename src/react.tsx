"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type CSSProperties,
} from "react";
import { Chart as ChartInstance } from "./chart/chart";
import type { ChartOptions } from "./chart/options";
import type { WorkspaceOptions } from "./ui/types";
import type { Workspace as WorkspaceInstance } from "./ui/workspace";
import {
  forwardEvents,
  mountWorkspace,
  updateChart,
  type ChartEventHandlers,
  type MountedWorkspace,
} from "./update";

export type { ChartEvents } from "./chart/chart";
export type { ChartOptions } from "./chart/options";
export type { WorkspaceOptions } from "./ui/types";
export type { ChartEventHandlers } from "./update";

// The PURE marks below let a bundler leave out the toolbars when only `Chart` is used.

// React 18 warns about layout effects while it renders on the server.
const useBrowserEffect = typeof document === "undefined" ? useEffect : useLayoutEffect;

export interface ChartProps extends ChartOptions {
  /** The chart fills this `<div>`, so give it a height. */
  className?: string;
  style?: CSSProperties;
  /** Event handlers by name: `{ crosshair: (event) => … }`. They may change with every render. */
  on?: ChartEventHandlers;
  /** Runs once the chart exists. */
  onReady?: (chart: ChartInstance) => void;
}

/**
 * A chart without toolbars. `ref` gives the `Chart` instance.
 *
 * The chart is created once. Changed props are applied to it, and only those, so what the user did
 * in the chart survives a render. `chartTypeOptions`, `indicators`, `drawingScope`, `indicatorScope`
 * and `state` only matter when it is created. Keep `feed`, `data`, `markers`, `overlays` and
 * `formatPrice` the same between renders (`useMemo`, `useCallback`) unless they really changed.
 */
export const Chart = /* @__PURE__ */ forwardRef<ChartInstance, ChartProps>(function Chart(
  { className, style, on, onReady, ...options },
  ref,
) {
  const container = useRef<HTMLDivElement>(null);
  const chart = useRef<ChartInstance>(null);
  const applied = useRef<ChartOptions>(options);
  const known = useRef<ChartInstance>(null);
  const handlers = useRef(on);

  useBrowserEffect(() => {
    handlers.current = on;
  });
  useBrowserEffect(() => {
    const created = new ChartInstance(container.current!, applied.current);
    chart.current = created;
    forwardEvents(created, () => handlers.current);
    return () => {
      // StrictMode and <Activity> run this effect again. The user's work has to come back.
      applied.current = { ...applied.current, state: created.getState() };
      created.destroy();
    };
  }, []);
  useBrowserEffect(() => {
    const current = chart.current!;
    updateChart(current, applied.current, options);
    applied.current = options;
    // Not earlier: a component that comes back opens its chart with the options it had before.
    if (known.current === current) return;
    known.current = current;
    onReady?.(current);
  });
  useImperativeHandle(ref, () => chart.current!, []);

  return <div ref={container} className={className} style={style} />;
});

export interface WorkspaceProps extends WorkspaceOptions {
  /** The workspace fills this `<div>`, so give it a height. */
  className?: string;
  style?: CSSProperties;
  /** Runs once the workspace exists, and again when changed props needed a new one. */
  onReady?: (workspace: WorkspaceInstance) => void;
}

/**
 * Charts with toolbars, dialogs and legends. `ref` gives the `Workspace` instance.
 *
 * Changes of `chart` are applied to every chart of the layout, like the props of `Chart`, and
 * `layout` changes the grid. Another `messages`, `topBar`, `drawingBar` or `legend` builds a new
 * workspace that keeps the state. The other props only matter at the start.
 */
export const Workspace = /* @__PURE__ */ forwardRef<WorkspaceInstance, WorkspaceProps>(
  function Workspace({ className, style, onReady, ...options }, ref) {
    const container = useRef<HTMLDivElement>(null);
    const workspace = useRef<WorkspaceInstance>(null);
    const mounted = useRef<MountedWorkspace>(null);
    const applied = useRef<WorkspaceOptions>(options);
    const ready = useRef(onReady);

    useBrowserEffect(() => {
      ready.current = onReady;
    });
    useBrowserEffect(() => {
      const created = mountWorkspace(container.current!, applied.current, (instance) => {
        workspace.current = instance;
        ready.current?.(instance);
      });
      mounted.current = created;
      return () => {
        applied.current = { ...applied.current, state: created.destroy() };
      };
    }, []);
    useBrowserEffect(() => {
      mounted.current!.update(options);
      applied.current = options;
    });
    const { messages, topBar, drawingBar, legend } = options;
    // The list is often written inline.
    const items = topBar && topBar.join();
    useImperativeHandle(ref, () => workspace.current!, [messages, items, drawingBar, legend]);

    return <div ref={container} className={className} style={style} />;
  },
);
