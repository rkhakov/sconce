const DEFAULT_SPACING = 8;
/** Empty bars kept to the right of the newest one. */
const RIGHT_OFFSET = 6;
/** The view can never be dragged so far that fewer bars than this remain in it. */
const MIN_VISIBLE = 2;

/**
 * Maps bar indexes to pixels. Bars are evenly spaced by index, so nights and weekends take no room.
 * A "logical" position is a fractional index: bar `i` covers `i - 0.5` to `i + 0.5`.
 */
export class TimeScale {
  width = 0;
  /** Number of bars. */
  count = 0;
  barSpacing = DEFAULT_SPACING;
  /** Logical position of the right edge. */
  right = RIGHT_OFFSET;
  pixelRatio = 1;
  /** The range that was asked for last, and where it put the view. */
  #asked: { left: number; right: number; to: number; barSpacing: number } | null = null;

  get left(): number {
    return this.logicalAt(0);
  }

  /** Moves in whole device pixels, so that a pan shifts every bar by the same amount. */
  x(logical: number): number {
    const origin = this.width - this.right * this.barSpacing;
    return logical * this.barSpacing + Math.round(origin * this.pixelRatio) / this.pixelRatio;
  }

  logicalAt(x: number): number {
    return this.right - (this.width - x) / this.barSpacing;
  }

  /** First and last bar with any pixel in view, inclusive. `from > to` when there is none. */
  visible(): { from: number; to: number } {
    return {
      from: Math.max(0, Math.ceil(this.left - 0.5)),
      to: Math.min(this.count - 1, Math.floor(this.right + 0.5)),
    };
  }

  /**
   * A range that was asked for stays whole, until something else has moved the view. The toolbars and
   * a wider price axis take their room only after a host has set it. Any other view keeps its zoom
   * and its right edge.
   */
  resize(width: number): void {
    this.width = width;
    const asked = this.#asked;
    const unmoved = asked?.barSpacing === this.barSpacing && Math.abs(asked.to - this.right) < 1e-6;
    if (width && unmoved) this.setRange(asked.left, asked.right);
    else this.clamp();
  }

  pan(dx: number): void {
    this.right -= dx / this.barSpacing;
    this.clamp();
  }

  /** Scales by `factor` around the pixel `x`. */
  zoom(factor: number, x: number): void {
    const anchor = this.logicalAt(x);
    this.setSpacing(this.barSpacing * factor);
    this.right = anchor + (this.width - x) / this.barSpacing;
    this.clamp();
  }

  /** `count` is how many bars the view may be zoomed out to. */
  setSpacing(spacing: number, count = this.count): void {
    const smallest = Math.min(2, this.width / (count * 1.2 + 10));
    const largest = Math.max(40, this.width / 4);
    this.barSpacing = Math.min(largest, Math.max(smallest, spacing));
  }

  setRange(left: number, right: number): void {
    this.setSpacing(this.width / Math.max(1, right - left));
    const visible = this.width / this.barSpacing;
    // The bar spacing has limits. A range too short for them is centered, one too long is cut on
    // the left.
    this.right = visible > right - left ? (left + right + visible) / 2 : right;
    this.clamp();
    this.#asked = { left, right, to: this.right, barSpacing: this.barSpacing };
  }

  /** Takes over bars added before the first one, or dropped when negative. The picture stays. */
  prepend(count: number): void {
    this.count += count;
    this.right += count;
    const asked = this.#asked;
    if (asked)
      this.#asked = {
        ...asked,
        left: asked.left + count,
        right: asked.right + count,
        to: asked.to + count,
      };
  }

  /**
   * Takes over a new bar count at the end. If the newest bar was in view it stays there: new bars
   * first use up any wide gap on the right, then push the view along.
   */
  extend(count: number): void {
    const gap = this.right - (this.count - 1);
    this.count = count;
    if (gap >= 0) this.right = Math.max(this.right, count - 1 + Math.min(gap, RIGHT_OFFSET));
  }

  /** The newest bars at the current zoom. */
  scrollToEnd(): void {
    this.right = this.count - 1 + RIGHT_OFFSET;
  }

  fit(): void {
    if (this.count) this.setRange(-1, this.count + 1);
  }

  resetZoom(): void {
    this.barSpacing = DEFAULT_SPACING;
    this.scrollToEnd();
  }

  clamp(): void {
    // Not shown yet, or squeezed to nothing: there is no view to keep bars in.
    if (!this.width) return;
    const reach = Math.min(MIN_VISIBLE, this.count) - 0.5;
    const visible = this.width / this.barSpacing;
    this.right = Math.min(this.count - 1 - reach + visible, Math.max(reach, this.right));
  }
}
