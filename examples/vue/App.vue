<script setup lang="ts">
import type { Chart as ChartInstance, Timeframe } from "svechka";
import { Chart } from "svechka/vue";
import { ref, useTemplateRef } from "vue";
import { demoFeed } from "../shared/demo-feed";

const TIMEFRAMES: Timeframe[] = ["15m", "1h", "4h", "1d"];
const timeframe = ref<Timeframe>("1h");
const close = ref("");
const view = useTemplateRef<{ chart: ChartInstance }>("view");
</script>

<template>
  <div class="controls">
    <button
      v-for="option in TIMEFRAMES"
      :key="option"
      :aria-pressed="option === timeframe"
      @click="timeframe = option"
    >
      {{ option }}
    </button>
    <button @click="view?.chart.fit()">Fit</button>
    <output>{{ close }}</output>
  </div>
  <Chart
    ref="view"
    class="chart"
    :feed="demoFeed"
    symbol="ETHUSDT"
    :timeframe="timeframe"
    :indicators="['volume', 'bollinger']"
    @bars-change="(bars) => (close = bars.length ? `Close ${bars.at(-1)!.close}` : '')"
  />
</template>
