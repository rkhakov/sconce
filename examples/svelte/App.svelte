<script lang="ts">
  import type { Chart as ChartInstance, Timeframe } from "svechka";
  import { Chart } from "svechka/svelte";
  import { demoFeed } from "../shared/demo-feed";

  const TIMEFRAMES: Timeframe[] = ["15m", "1h", "4h", "1d"];
  const INDICATORS = ["volume", "ichimoku"];
  let timeframe: Timeframe = $state("1h");
  let close = $state("");
  let chart: ChartInstance | undefined = $state.raw();
</script>

<div class="controls">
  {#each TIMEFRAMES as option (option)}
    <button aria-pressed={option === timeframe} onclick={() => (timeframe = option)}>
      {option}
    </button>
  {/each}
  <button onclick={() => chart?.fit()}>Fit</button>
  <output>{close}</output>
</div>
<Chart
  bind:chart
  class="chart"
  feed={demoFeed}
  symbol="XAUUSD"
  {timeframe}
  indicators={INDICATORS}
  on={{ barsChange: (bars) => (close = bars.length ? `Close ${bars.at(-1)!.close}` : "") }}
/>
