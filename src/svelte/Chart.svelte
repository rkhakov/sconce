<script lang="ts">
  import { Chart, type ChartOptions } from "svechka";
  import { onMount, untrack } from "svelte";
  import { copyChartOptions, forwardEvents, updateChart } from "../update.js";
  import type { ChartProps } from "./index.js";

  let {
    class: className,
    style,
    on,
    onready,
    chart = $bindable(),
    ...options
  }: ChartProps = $props();

  let container: HTMLDivElement;
  let created: Chart;
  let applied: ChartOptions;

  onMount(() => {
    applied = copyChartOptions(options);
    created = new Chart(container, applied);
    forwardEvents(created, () => on);
    chart = created;
    onready?.(created);
    return () => created.destroy();
  });

  $effect(() => {
    const next = copyChartOptions(options);
    untrack(() => updateChart(created, applied, next));
    applied = next;
  });
</script>

<div bind:this={container} class={className} {style}></div>
