<script lang="ts">
  import { Chart, Workspace } from "svechka/svelte";
  import { start } from "./page";

  const options = $state({ ...start });
  window.change = (changes) => Object.assign(options, changes);

  let chart: Window["chart"] = $state();
  let workspace: Window["workspace"] = $state();
  $effect(() => {
    window.chart = chart;
    window.workspace = workspace;
  });
</script>

<Chart {...options} class="chart" bind:chart />
<Workspace chart={options} class="workspace" bind:workspace />
