import type { Chart as ChartInstance, Marker } from "svechka";
import { Chart } from "svechka/react";
import { StrictMode, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { demoBars, demoFeed } from "../shared/demo-feed";

const SYMBOLS = ["BTCUSDT", "ETHUSDT", "SOLUSDT"];
const INDICATORS = ["volume"];

/** Signs on the five hours of the last week in which the price moved most. */
const biggestMoves = (symbol: string): Marker[] =>
  demoBars(symbol, "1h", 168)
    .map(({ time, open, close }) => ({ time, percent: (close / open - 1) * 100 }))
    .sort((a, b) => Math.abs(b.percent) - Math.abs(a.percent))
    .slice(0, 5)
    .sort((a, b) => a.time - b.time)
    .map(({ time, percent }) => ({
      id: String(time),
      time,
      position: percent > 0 ? "below" : "above",
      shape: percent > 0 ? "arrowUp" : "arrowDown",
      color: percent > 0 ? "up" : "down",
      text: `${percent > 0 ? "+" : ""}${percent.toFixed(2)}%`,
    }));

const App = () => {
  const chart = useRef<ChartInstance>(null);
  const [symbol, setSymbol] = useState(SYMBOLS[0]!);
  const [selected, setSelected] = useState<string | null>(null);
  const [price, setPrice] = useState<number | null>(null);
  // A new array counts as new markers, so it is only built when the symbol changes.
  const markers = useMemo(() => biggestMoves(symbol), [symbol]);

  const show = (id: string) => {
    setSelected(id);
    chart.current?.scrollToMarker(id);
  };

  return (
    <>
      <div className="controls">
        {SYMBOLS.map((name) => (
          <button key={name} aria-pressed={name === symbol} onClick={() => setSymbol(name)}>
            {name}
          </button>
        ))}
        <button onClick={() => chart.current?.scrollToEnd()}>Latest bar</button>
        <output>{price === null ? "Point at the chart" : chart.current?.formatPrice(price)}</output>
      </div>
      <Chart
        ref={chart}
        className="chart"
        feed={demoFeed}
        symbol={symbol}
        timeframe="1h"
        indicators={INDICATORS}
        markers={markers}
        on={{
          crosshair: (at) => setPrice(at?.price ?? null),
          markerClick: ({ id }) => setSelected(id),
        }}
      />
      <div className="controls">
        Biggest moves of the week:
        {markers.map(({ id, text }) => (
          <button key={id} aria-pressed={id === selected} onClick={() => show(id)}>
            {text}
          </button>
        ))}
      </div>
    </>
  );
};

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
