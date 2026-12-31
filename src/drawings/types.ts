import type { Fields, FieldValue, FieldValues } from "../fields";
import type { Shape } from "../paint/shapes";
import type { Anchor, Bar, Point, Timeframe } from "../types";
import type { Theme } from "../view/theme";

/** A drawing as it is stored in saved state. Never mutated; edits produce a new object. */
export interface Drawing {
  readonly id: string;
  readonly type: string;
  /** `"main"`, or the id of the indicator whose pane it is drawn on. */
  readonly pane: string;
  readonly points: readonly Anchor[];
  readonly style: Readonly<Record<string, FieldValue>>;
  readonly locked: boolean;
  readonly hidden: boolean;
}

/** Converts between data and pixels inside one pane. */
export interface PaneView {
  readonly width: number;
  readonly height: number;
  readonly bars: readonly Bar[];
  readonly timeframe: Timeframe;
  readonly theme: Theme;
  /** BCP 47 tag for numbers and units. */
  readonly locale: string;
  /** Center of the bar that holds `time`. Works past both ends of the data. */
  x(time: number): number;
  y(price: number): number;
  timeAt(x: number): number;
  priceAt(y: number): number;
  /** Bar index that holds `time`; negative or past the end when extrapolated. */
  indexOf(time: number): number;
  formatPrice(price: number): string;
}

export interface DrawingContext<F extends Fields = Fields> {
  /** Anchors in data terms. */
  anchors: readonly Anchor[];
  /** The same anchors in pixels. */
  points: readonly Point[];
  style: FieldValues<F>;
  view: PaneView;
}

export interface DrawingDefinition<F extends Fields = Fields> {
  /** Stable id stored in saved state. */
  type: string;
  name: string;
  /** Inner markup of a 24×24 stroke icon, for example `<path d="M4 20 20 4"/>`. */
  icon: string;
  /** How many clicks place the drawing. */
  points: number;
  /** Style settings. `color`, `width` and `dash` get quick controls in the default UI. */
  style: F;
  /** What to paint. Also used while the drawing is being placed, once every anchor has a value. */
  shapes(context: DrawingContext<F>): readonly Shape[];
  /** Resize handles in pixels. Default: one on each anchor. */
  handles?(context: DrawingContext<F>): readonly Point[];
  /** Anchors after handle `index` moved to `to`. Default: replace that anchor. */
  moveHandle?(
    anchors: readonly Anchor[],
    index: number,
    to: Anchor,
    view: PaneView,
  ): readonly Anchor[];
}
