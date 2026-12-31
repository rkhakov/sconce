import { Chart, Workspace } from "svechka/vue";
import { createApp, h, shallowRef } from "vue";
import { start } from "./page";

const options = shallowRef(start);
window.change = (changes) => (options.value = { ...options.value, ...changes });

createApp(() => [
  h(Chart, { ...options.value, class: "chart", onReady: (chart) => (window.chart = chart) }),
  h(Workspace, {
    chart: options.value,
    class: "workspace",
    onReady: (workspace) => (window.workspace = workspace),
  }),
]).mount("#app");
