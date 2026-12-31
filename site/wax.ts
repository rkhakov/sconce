import { defineChartType } from "svechka";

const FLAME = "#f0502d";
const TURN = 2 * Math.PI;

/** Traces a drop that stands on `x`, `y` and leans by `lean`. */
const drop = (
  canvas: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  lean: number,
) => {
  const half = width / 2;
  const tip = x + lean * height;
  canvas.beginPath();
  canvas.moveTo(tip, y - height);
  canvas.bezierCurveTo(
    tip + half * 0.5,
    y - height * 0.65,
    x + half,
    y - height * 0.5,
    x + half,
    y - half,
  );
  canvas.arc(x, y - half, half, 0, Math.PI);
  canvas.bezierCurveTo(
    x - half,
    y - height * 0.5,
    tip - half * 0.5,
    y - height * 0.65,
    tip,
    y - height,
  );
  canvas.fill();
};

/** Candles of wax. A bar that closed higher burns, and one that closed lower has gone out. */
export const wax = defineChartType({
  type: "wax",
  name: "Wax candles",
  icon: '<path d="M8.5 11h7v10h-7zM12 11V9M12 2.500c1.5 2 2.3 3 2.3 4.200a2.3 2.3 0 0 1-4.6 0c0-1.2.8-2.2 2.3-4.200z"/>',
  options: {
    /** Goes from 0 to 1 and starts over. The flames then sway without a jump. */
    wind: { kind: "number", label: "Wind", default: 0, min: 0, max: 1, step: 0.01 },
  },
  extent: "range",
  paint({ canvas, bars, from, to, barSpacing, theme, options, x, y }) {
    const width = Math.max(1, barSpacing * 0.68);
    const wick = Math.max(1, Math.min(3, width / 8));
    for (let i = from; i <= to; i += 1) {
      const { open, high, low, close } = bars[i]!;
      const rising = close >= open;
      const center = x(i);
      const left = center - width / 2;
      const tip = y(high);
      const top = y(Math.max(open, close));
      const height = Math.max(2, y(Math.min(open, close)) - top);

      canvas.fillStyle = theme.text;
      canvas.fillRect(center - wick / 2, tip, wick, y(low) - tip);
      canvas.fillStyle = rising ? theme.up : theme.down;
      canvas.fillRect(left, top, width, height);
      if (width < 8) continue;

      // Light falls from the left.
      canvas.fillStyle = "#ffffff40";
      canvas.fillRect(left + width * 0.14, top, width * 0.16, height);

      const sway = Math.sin(TURN * (options.wind + i * 0.37));
      if (rising) {
        const lean = 0.1 * sway + 0.05 * Math.sin(TURN * (3 * options.wind + i * 0.21));
        const size = width * (0.62 + 0.03 * sway);
        canvas.fillStyle = FLAME;
        drop(canvas, center, tip + 2, size, size * 1.9, lean);
        canvas.fillStyle = "#ffffff";
        drop(canvas, center, tip, size * 0.45, size * 0.85, lean);
      } else {
        const reach = width * 0.3;
        canvas.beginPath();
        canvas.moveTo(center, tip - 3);
        canvas.bezierCurveTo(
          center + reach * (1 + sway),
          tip - 3 - width * 0.4,
          center - reach * (1 + sway),
          tip - 3 - width * 0.7,
          center + reach * sway,
          tip - 3 - width * 1.1,
        );
        canvas.globalAlpha = 0.45;
        canvas.lineWidth = wick;
        canvas.lineCap = "round";
        canvas.strokeStyle = theme.text;
        canvas.stroke();
        canvas.globalAlpha = 1;
      }
    }
  },
});
