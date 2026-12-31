import { Chart } from "svechka";
import { attachLegend } from "svechka/ui";
import { demoBars } from "../shared/demo-feed";

const bars = demoBars("EURUSD", "15m", 600);

const chart = new Chart(document.getElementById("chart")!, {
  symbol: "EURUSD",
  timeframe: "15m",
  indicators: ["volume", "supertrend", "macd"],
});
attachLegend(chart);

const play = document.getElementById("play") as HTMLButtonElement;
const step = document.getElementById("step") as HTMLInputElement;
const date = document.getElementById("date") as HTMLOutputElement;
step.min = "1";
step.max = String(bars.length);

/** Bars on the chart. Indicators see no others, so nothing on it knows the future. */
let count = 400;
const refresh = () => {
  step.value = String(count);
  date.textContent = new Date(bars[count - 1]!.time).toLocaleString("en", {
    dateStyle: "medium",
    timeStyle: "short",
  });
};

const jump = (to: number) => {
  count = to;
  chart.setData(bars.slice(0, count));
  // `setData` leaves the view where it was, which can be far from the new last bar.
  chart.scrollToEnd();
  refresh();
};

let timer = 0;
const pause = () => {
  clearInterval(timer);
  timer = 0;
  play.textContent = "Play";
};
play.onclick = () => {
  if (timer) return pause();
  if (count === bars.length) jump(1);
  play.textContent = "Pause";
  timer = window.setInterval(() => {
    chart.updateBar(bars[count]!);
    count += 1;
    refresh();
    if (count === bars.length) pause();
  }, 150);
};
step.oninput = () => jump(step.valueAsNumber);
jump(count);
