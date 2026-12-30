import type { Component } from "svelte";
import type { Chart as ChartInstance } from "../chart/chart";
import type { ChartOptions } from "../chart/options";
import type { WorkspaceOptions } from "../ui/types";
import type { Workspace as WorkspaceInstance } from "../ui/workspace";
import type { ChartEventHandlers } from "../update";
import ChartComponent from "./Chart.svelte";
import WorkspaceComponent from "./Workspace.svelte";

export type { ChartEvents } from "../chart/chart";
export type { ChartOptions } from "../chart/options";
export type { WorkspaceOptions } from "../ui/types";
export type { ChartEventHandlers } from "../update";

export interface ChartProps extends ChartOptions {
  /** The chart fills this `<div>`, so give it a height. */
  class?: string;
  style?: string;
  /** Event handlers by name: `{ crosshair: (event) => … }`. */
  on?: ChartEventHandlers;
  /** Runs once the chart exists. */
  onready?: (chart: ChartInstance) => void;
  /** The `Chart` instance, for `bind:chart`. */
  chart?: ChartInstance;
}

/**
 * A chart without toolbars.
 *
 * Changed props are applied to the chart, and only those, so what the user did in the chart stays.
 * `chartTypeOptions`, `indicators`, `drawingScope`, `indicatorScope` and `state` only matter when it
 * is created. For new bars or markers pass a new array (`$state.raw`): changes inside one are not
 * noticed.
 */
export const Chart: Component<ChartProps, object, "chart"> = ChartComponent;

export interface WorkspaceProps extends WorkspaceOptions {
  /** The workspace fills this `<div>`, so give it a height. */
  class?: string;
  style?: string;
  /** Runs once the workspace exists, and again when changed props needed a new one. */
  onready?: (workspace: WorkspaceInstance) => void;
  /** The `Workspace` instance, for `bind:workspace`. */
  workspace?: WorkspaceInstance;
}

/**
 * Charts with toolbars, dialogs and legends.
 *
 * Changes of `chart` are applied to every chart of the layout, like the props of `Chart`, and
 * `layout` changes the grid. Another `messages`, `topBar`, `drawingBar` or `legend` builds a new
 * workspace that keeps the state. The other props only matter at the start.
 */
export const Workspace: Component<WorkspaceProps, object, "workspace"> = WorkspaceComponent;
