import type { ScaleMode } from "../types";

interface PriceTick {
  y: number;
  /** Price for linear and log, percent or index points for the relative modes. */
  value: number;
}

/**
 * Smallest of 1, 2, 2.5, 5 × 10ⁿ that is at least `size` and a whole number of price steps: prices
 * in cents must not get an axis in steps of 0.025.
 */
const niceStep = (size: number, minMove: number): number => {
  const least = Math.max(size, minMove);
  const magnitude = 10 ** Math.floor(Math.log10(least) + 1e-9);
  const nice = [1, 2, 2.5, 5, 10]
    .map((step) => step * magnitude)
    .find((step) => {
      const moves = minMove && step / minMove;
      return step >= least * (1 - 1e-9) && Math.abs(moves - Math.round(moves)) < 1e-6;
    });
  return nice ?? Math.ceil(least / minMove - 1e-9) * minMove;
};

/** Mantissas for log axes that span decades, densest first. */
const LOG_STEPS = [[1, 1.5, 2, 3, 4, 5, 6, 8], [1, 2, 3, 5], [1, 2, 5], [1, 3], [1]];

/**
 * Maps prices to pixels inside one pane. The range is kept in scale units: the price itself, its
 * logarithm, or its change from `base`, so panning and zooming are linear in every mode.
 */
export class PriceScale {
  height = 0;
  /** Fit the visible bars on every frame. Turned off by dragging the axis. */
  auto = true;
  mode: ScaleMode = "linear";
  /** Price that counts as 0% or 100 in the relative modes. */
  base = 1;
  min = 0;
  max = 1;

  toUnit(price: number): number {
    switch (this.mode) {
      case "linear":
        return price;
      case "log":
        return price > 0 ? Math.log(price) : -Infinity;
      case "percent":
        return ((price - this.base) / Math.abs(this.base)) * 100;
      case "indexed":
        return ((price - this.base) / Math.abs(this.base)) * 100 + 100;
    }
  }

  fromUnit(unit: number): number {
    switch (this.mode) {
      case "linear":
        return unit;
      case "log":
        return Math.exp(unit);
      case "percent":
        return this.base + (Math.abs(this.base) * unit) / 100;
      case "indexed":
        return this.base + (Math.abs(this.base) * (unit - 100)) / 100;
    }
  }

  /** Counts from another price in the relative modes. The same prices stay in view. */
  rebase(base: number): void {
    if (this.mode === "linear" || this.mode === "log") return;
    const low = this.fromUnit(this.min);
    const high = this.fromUnit(this.max);
    this.base = base;
    this.min = this.toUnit(low);
    this.max = this.toUnit(high);
  }

  y(price: number): number {
    // Prices a log scale cannot show land far below the pane instead of at infinity.
    return Math.min(1e7, ((this.max - this.toUnit(price)) / (this.max - this.min)) * this.height);
  }

  priceAt(y: number): number {
    return this.fromUnit(this.max - (y / this.height) * (this.max - this.min));
  }

  /** Shows `low` to `high` with a share of the height left empty above and below. */
  fit(low: number, high: number, margin: { top: number; bottom: number }): void {
    let min = this.toUnit(low);
    let max = this.toUnit(high);
    if (max - min <= 1e-12 * Math.abs(max)) {
      const pad = this.mode === "log" ? 0.01 : Math.abs(max) * 0.01 || 1;
      min -= pad;
      max += pad;
    }
    const unit = (max - min) / (1 - margin.top - margin.bottom);
    this.max = max + unit * margin.top;
    this.min = min - unit * margin.bottom;
  }

  pan(dy: number): void {
    const shift = (dy / this.height) * (this.max - this.min);
    this.min += shift;
    this.max += shift;
  }

  zoom(factor: number): void {
    const middle = (this.min + this.max) / 2;
    const half = Math.max((this.max - this.min) / 2 / factor, Math.abs(middle) * 1e-9, 1e-12);
    this.min = middle - half;
    this.max = middle + half;
  }

  /** Round values at least `gap` pixels apart. They depend on the zoom only, never on the pan. */
  ticks(gap: number, minMove: number): PriceTick[] {
    if (this.height <= 0) return [];
    const perPixel = (this.max - this.min) / this.height;
    if (this.mode !== "log") {
      const smallest = this.mode === "linear" ? minMove : 0.01;
      return this.#multiples(niceStep(perPixel * gap, smallest), this.min, this.max);
    }
    const low = Math.exp(this.min);
    const high = Math.exp(this.max);
    if (high / low < 4) {
      const step = niceStep(high - Math.exp(this.max - perPixel * gap), minMove);
      return this.#multiples(step, low, high);
    }
    const spacing = gap * perPixel;
    const steps = LOG_STEPS.find((set) =>
      [...set, 10].every((step, i, all) => i === 0 || Math.log(step / all[i - 1]!) >= spacing),
    );
    const decades = steps ? 1 : Math.ceil(spacing / Math.LN10);
    const values: number[] = [];
    // Counted in powers: on an axis dragged far out the prices themselves leave the number range.
    const first = Math.floor(this.min / Math.LN10 / decades) * decades;
    for (let power = first; power * Math.LN10 <= this.max; power += decades)
      for (const step of steps ?? [1]) values.push(step * 10 ** power);
    return values
      .filter((value) => value > 0 && value < Infinity && value >= low && value <= high)
      .map((value) => ({ value, y: this.y(value) }));
  }

  #multiples(step: number, low: number, high: number): PriceTick[] {
    const ticks: PriceTick[] = [];
    for (let i = Math.ceil(low / step - 1e-9); i * step <= high; i += 1) {
      const value = Number((i * step).toPrecision(12));
      const unit = this.mode === "log" ? Math.log(value) : value;
      ticks.push({ value, y: ((this.max - unit) / (this.max - this.min)) * this.height });
    }
    return ticks;
  }
}
