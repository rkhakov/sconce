import {
  defineComponent,
  h,
  markRaw,
  onBeforeUnmount,
  onMounted,
  shallowRef,
  toRaw,
  watch,
  type PropType,
} from "vue";
import { Chart as ChartInstance, type ChartEvents } from "./chart/chart";
import type { ChartOptions } from "./chart/options";
import type { WorkspaceOptions } from "./ui/types";
import type { Workspace as WorkspaceInstance } from "./ui/workspace";
import {
  CHART_EVENTS,
  copyChartOptions,
  copyWorkspaceOptions,
  mountWorkspace,
  updateChart,
} from "./update";

export type { ChartEvents } from "./chart/chart";
export type { ChartOptions } from "./chart/options";
export type { WorkspaceOptions } from "./ui/types";

// The PURE marks below let a bundler leave out the toolbars when only `Chart` is used.

/**
 * Declares every option as a prop. Vue turns an absent boolean into false unless it has a default,
 * and `<Chart grid />` into true only when it knows that `grid` is one.
 */
const declareProps = <O extends object>(types: Record<keyof O, BooleanConstructor | null>) =>
  Object.fromEntries(
    Object.entries(types).map(([name, type]) => [name, { type, default: undefined }]),
  ) as { [K in keyof O]-?: { type: PropType<O[K]>; default: undefined } };

/**
 * With the feed itself instead of the proxy that a reactive object puts around it, which could not
 * reach the private fields of a class.
 */
const copyOptions = (options: ChartOptions): ChartOptions => ({
  ...copyChartOptions(options),
  feed: toRaw(options.feed),
});

/**
 * A chart without toolbars that fills its `<div>`, so give it a height. Emits `ready` with the
 * `Chart` instance and every event of `ChartEvents`. A template ref has the instance as `chart`.
 *
 * Changed props are applied to the chart, and only those, so what the user did in the chart stays.
 * `chartTypeOptions`, `indicators`, `drawingScope`, `indicatorScope` and `state` only matter when it
 * is created. For new bars or markers pass a new array: changes inside one are not noticed.
 */
export const Chart = /* @__PURE__ */ defineComponent({
  name: "SvechkaChart",
  props: /* @__PURE__ */ declareProps<ChartOptions>({
    symbol: null,
    timeframe: null,
    feed: null,
    data: null,
    chartType: null,
    chartTypeOptions: null,
    scaleMode: null,
    theme: null,
    colors: null,
    timezone: null,
    exchangeTimezone: null,
    locale: null,
    priceFormat: null,
    formatPrice: null,
    crosshair: null,
    grid: Boolean,
    lastPriceLine: Boolean,
    wheelZoom: Boolean,
    indicators: null,
    drawingScope: null,
    indicatorScope: null,
    markers: null,
    overlays: null,
    state: null,
  }),
  emits: /* @__PURE__ */ (CHART_EVENTS as string[]).concat("ready") as unknown as {
    [K in keyof ChartEvents]: (payload: ChartEvents[K]) => true;
  } & { ready: (chart: ChartInstance) => true },
  expose: ["chart"],
  setup(props, { emit }) {
    const container = shallowRef<HTMLElement>();
    const chart = shallowRef<ChartInstance>();
    onMounted(() => {
      // Raw, because a reactive proxy around the instance could not reach its private fields.
      let applied = copyOptions(props);
      const created = markRaw(new ChartInstance(container.value!, applied));
      chart.value = created;
      for (const event of CHART_EVENTS)
        created.on(event, (payload) =>
          (emit as (name: string, value: unknown) => void)(event, payload),
        );
      watch(
        () => copyOptions(props),
        (next) => {
          // `watch` would call options that the chart refused the previous ones.
          updateChart(created, applied, next);
          applied = next;
        },
      );
      onBeforeUnmount(() => created.destroy());
      emit("ready", created);
    });
    return { container, chart };
  },
  render: () => h("div", { ref: "container" }),
});

/**
 * Charts with toolbars, dialogs and legends, filling a `<div>` that needs a height. Emits `ready`
 * with the `Workspace` instance, which a template ref has as `workspace`.
 *
 * Changes of `chart` are applied to every chart of the layout, like the props of `Chart`, and
 * `layout` changes the grid. Another `messages`, `topBar`, `drawingBar` or `legend` builds a new
 * workspace that keeps the state, and `ready` is emitted again. The other props only matter at the
 * start.
 */
export const Workspace = /* @__PURE__ */ defineComponent({
  name: "SvechkaWorkspace",
  props: /* @__PURE__ */ declareProps<WorkspaceOptions>({
    layout: null,
    sync: null,
    chart: null,
    charts: null,
    onChart: null,
    state: null,
    topBar: null,
    drawingBar: Boolean,
    legend: Boolean,
    timeframes: null,
    messages: null,
  }),
  emits: { ready: (_workspace: WorkspaceInstance) => true },
  expose: ["workspace"],
  setup(props, { emit }) {
    const container = shallowRef<HTMLElement>();
    const workspace = shallowRef<WorkspaceInstance>();
    const options = (): WorkspaceOptions => ({
      ...copyWorkspaceOptions(props),
      ...(props.chart && { chart: copyOptions(props.chart) }),
      onChart: (chart) => {
        markRaw(chart);
        return props.onChart?.(chart);
      },
    });
    onMounted(() => {
      const first = options();
      const mounted = mountWorkspace(container.value!, first, (created) => {
        workspace.value = markRaw(created);
        markRaw(created.layout);
        emit("ready", created);
      });
      watch(options, (next) => mounted.update(next));
      onBeforeUnmount(() => mounted.destroy());
      mounted.update(first);
    });
    return { container, workspace };
  },
  render: () => h("div", { ref: "container" }),
});
