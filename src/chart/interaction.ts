import { hitDrawings, moveHandle } from "../drawings/geometry";
import { createDrawing, drawingRegistry, type DrawingManager } from "../drawings/manager";
import type { Drawing } from "../drawings/types";
import { shortcutKey } from "../keys";
import { hitMarkers, type Marker } from "../paint/markers";
import { distance } from "../paint/shapes";
import type { ChartDocument } from "../state/document";
import type { Anchor, CrosshairMode, Point } from "../types";
import type { CrosshairState } from "./render";
import { MIN_PANE_HEIGHT, type ChartView, type Pane, type Region } from "./view";

/** What the pointer needs from the chart. */
export interface InteractionHost {
  readonly element: HTMLElement;
  readonly view: ChartView;
  readonly document: ChartDocument;
  readonly drawings: DrawingManager;
  /** Drawings that cannot be painted cannot be hit either. */
  readonly failed: WeakSet<object>;
  readonly markers: readonly Marker[];
  readonly crosshairMode: CrosshairMode;
  readonly wheelZoom: boolean;
  /** The view moved or a scale changed. */
  viewChanged(): void;
  /** New heights, by pane id, for the panes on both sides of a dragged separator. */
  panesResized(heights: Record<string, number>): void;
  crosshairChanged(crosshair: CrosshairState | null): void;
  /** Repaint drawings, handles and cursor. */
  repaint(): void;
  clicked(point: Point, pane: Pane): void;
  doubleClicked(drawing: string | null): void;
  markerClicked(id: string): void;
}

/** What a drag that started on the chart is doing. Every pointer handler switches on this. */
type Gesture =
  | { kind: "idle" }
  /** Pressed on the plot; becomes a pan once the pointer moves. */
  | { kind: "pan"; from: Point; last: Point; pane: Pane; moved: boolean }
  | { kind: "pinch"; distance: number; center: number }
  | { kind: "scalePrice"; pane: Pane; last: number }
  | { kind: "scaleTime"; last: number }
  | { kind: "resizePanes"; above: Pane; below: Pane; from: number }
  | {
      kind: "drawing";
      origin: Drawing;
      handle: number | null;
      from: Point;
      pane: Pane;
      moved: boolean;
    }
  /** A finger held still shows the crosshair and moves it instead of the chart. */
  | { kind: "track" };

/** A drawing that still needs points. */
interface Placement {
  type: string;
  pane: string;
  placed: readonly Anchor[];
  cursor: Anchor;
  /** Where the current press began, and the placement to go back to when it does not count. */
  press: { at: Point; before: Placement | null } | null;
}

const LONG_PRESS = 350;
const WEAK_MAGNET = 14;

const isTouch = (event: PointerEvent) => event.pointerType === "touch";

const missingPoints = ({ type, placed }: Placement): number =>
  drawingRegistry.get(type)!.points - placed.length;

const samePoints = (a: readonly Anchor[], b: readonly Anchor[]): boolean =>
  a.every(({ time, price }, i) => time === b[i]?.time && price === b[i].price);

/** Turns pointer, wheel and keyboard input into calls on the chart. */
export class Interaction {
  readonly #host: InteractionHost;
  readonly #abort = new AbortController();
  readonly #pointers = new Map<number, Point>();
  #gesture: Gesture = { kind: "idle" };
  #placement: Placement | null = null;
  #longPress = 0;
  /** How often the button went down since a drawing was finished. */
  #pressesSincePlaced = 0;
  hovered: string | null = null;

  constructor(host: InteractionHost) {
    this.#host = host;
    const { element } = host;
    const { signal } = this.#abort;
    element.addEventListener("pointerdown", (event) => this.#down(event), { signal });
    element.addEventListener("pointermove", (event) => this.#move(event), { signal });
    element.addEventListener("pointerup", (event) => this.#up(event), { signal });
    element.addEventListener("pointercancel", (event) => this.#cancel(event), { signal });
    element.addEventListener("pointerleave", (event) => this.#leave(event), { signal });
    element.addEventListener("dblclick", (event) => this.#doubleClick(event), { signal });
    element.addEventListener("wheel", (event) => this.#wheel(event), { signal, passive: false });
    element.addEventListener("keydown", (event) => this.#key(event), { signal });
    // `touch-action: pan-y` lets the page scroll under a vertical swipe. Once a finger is doing
    // something on the chart, the page has to hold still.
    element.addEventListener(
      "touchmove",
      (event) => {
        const { kind } = this.#gesture;
        if (this.#placement || (kind !== "idle" && kind !== "pan")) event.preventDefault();
      },
      { signal, passive: false },
    );
  }

  destroy(): void {
    clearTimeout(this.#longPress);
    this.#abort.abort();
  }

  /** The drawing under construction, with the pointer standing in for the missing points. */
  get preview(): Drawing | null {
    const { tool } = this.#host.drawings;
    const placement = this.#placement;
    if (!placement || placement.type !== tool) return null;
    if (!placement.placed.length && !placement.press) return null;
    return this.#build(placement, "preview");
  }

  cancelPlacement(): void {
    this.#placement = null;
  }

  /** Lets go of whatever the pointer holds, because the bars under it are replaced. */
  reset(): void {
    clearTimeout(this.#longPress);
    this.#dropGesture();
    this.#placement = null;
  }

  /**
   * Ends a drag of a drawing where it began. Not with `cancel`: the step may hold more than the drag,
   * such as a color that was just picked.
   */
  #putBack(origin: Drawing): void {
    const { document } = this.#host;
    document.drawings = document.drawings.map((one) => (one.id === origin.id ? origin : one));
    document.commit();
  }

  /** Ends the gesture or the press as if it had not happened. A pan or a zoom stays. */
  #dropGesture(): void {
    if (this.#gesture.kind === "drawing" && this.#gesture.moved)
      this.#putBack(this.#gesture.origin);
    this.#gesture = { kind: "idle" };
    if (!this.#placement?.press) return;
    this.#placement = this.#placement.press.before;
    this.#host.repaint();
  }

  #build(placement: Placement, id?: string): Drawing {
    const missing = Array<Anchor>(missingPoints(placement)).fill(placement.cursor);
    return createDrawing({
      id,
      type: placement.type,
      pane: placement.pane,
      points: [...placement.placed, ...missing],
    });
  }

  #point(event: MouseEvent): Point {
    const box = this.#host.element.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  /**
   * Bar and price under the pointer, snapped to the bar and, with the magnet, to its prices. With
   * Shift the line from `fixed` is kept straight instead: the magnet would bend it again.
   */
  #anchor(pane: Pane, pointer: Point, event: PointerEvent, fixed?: Anchor): Anchor {
    const { view, drawings } = this.#host;
    const straight = event.shiftKey && fixed && this.#straighten(pane, fixed, pointer);
    const point = straight || pointer;
    const index = view.indexAt(point.x);
    const time = view.anchorTime(index);
    const y = point.y - pane.top;
    const inverted = event.ctrlKey || event.metaKey;
    const wanted = inverted ? (drawings.magnet === "off" ? "strong" : "off") : drawings.magnet;
    const magnet = straight ? "off" : wanted;
    const bar = view.bars[index];
    if (magnet !== "off" && bar && pane.id === "main") {
      const [price] = [bar.open, bar.high, bar.low, bar.close].sort(
        (a, b) => Math.abs(pane.scale.y(a) - y) - Math.abs(pane.scale.y(b) - y),
      );
      if (magnet === "strong" || Math.abs(pane.scale.y(price!) - y) <= WEAK_MAGNET)
        return { time, price: price! };
    }
    return { time, price: this.#roundPrice(pane, pane.scale.priceAt(y)) };
  }

  #roundPrice(pane: Pane, price: number): number {
    if (pane.id !== "main") return Number(price.toPrecision(8));
    const { minMove } = this.#host.view.priceFormat;
    return Number((Math.round(price / minMove) * minMove).toPrecision(12));
  }

  #down(event: PointerEvent): void {
    if (event.button !== 0) return;
    const host = this.#host;
    const { element, view, drawings } = host;
    const point = this.#point(event);
    const region = view.region(point);
    if (!region || !view.bars.length) return;
    element.setPointerCapture(event.pointerId);
    this.#pointers.set(event.pointerId, point);
    this.#pressesSincePlaced += 1;

    if (this.#pointers.size === 2) return this.#startPinch();
    if (this.#pointers.size > 2) return;

    if (drawings.tool && region.kind === "plot") {
      this.#press(point, region.pane, event);
      return;
    }
    switch (region.kind) {
      case "timeAxis":
        this.#gesture = { kind: "scaleTime", last: point.x };
        return;
      case "priceAxis":
        this.#gesture = { kind: "scalePrice", pane: region.pane, last: point.y };
        return;
      case "separator":
        this.#gesture = { ...region, kind: "resizePanes", from: point.y };
        return;
      case "plot":
        break;
    }
    const { pane } = region;
    const hit = this.#hit(point, pane, isTouch(event));
    if (hit) {
      drawings.select(hit.id);
      // Whoever hears of the selection may remove the drawing.
      const origin = drawings.get(hit.id);
      if (origin && !origin.locked) {
        const { handle } = hit;
        this.#gesture = { kind: "drawing", origin, handle, from: point, pane, moved: false };
        return;
      }
    }
    this.#gesture = { kind: "pan", from: point, last: point, pane, moved: false };
    if (isTouch(event))
      this.#longPress = window.setTimeout(() => {
        this.#gesture = { kind: "track" };
        this.#hover(point, pane);
      }, LONG_PRESS);
  }

  #move(event: PointerEvent): void {
    const { view, drawings } = this.#host;
    const point = this.#point(event);
    // A Ctrl+click on a Mac opens the context menu, and the button is let go there.
    if (this.#pointers.has(event.pointerId) && !event.buttons) this.#cancel(event);
    if (this.#pointers.has(event.pointerId)) this.#pointers.set(event.pointerId, point);
    const region = view.bars.length ? view.region(point) : null;

    const gesture = this.#gesture;
    if (this.#placement && drawings.tool && gesture.kind === "idle") {
      this.#aim(point, event);
      this.#hover(point, view.pane(this.#placement.pane));
      return;
    }
    switch (gesture.kind) {
      case "idle":
        if (isTouch(event)) return;
        this.#setHovered(region, point);
        this.#hover(point, region?.kind === "plot" ? region.pane : undefined);
        return;
      case "pan": {
        if (!gesture.moved && distance(gesture.from, point) < (isTouch(event) ? 8 : 3)) return;
        clearTimeout(this.#longPress);
        gesture.moved = true;
        view.time.pan(point.x - gesture.last.x);
        const pane = view.pane(gesture.pane.id);
        if (pane && !pane.scale.auto) pane.scale.pan(point.y - gesture.last.y);
        gesture.last = point;
        this.#host.viewChanged();
        if (!isTouch(event)) this.#hover(point, region?.kind === "plot" ? region.pane : undefined);
        return;
      }
      case "pinch":
        this.#pinch(gesture);
        return;
      case "scaleTime":
        view.time.zoom(Math.exp((gesture.last - point.x) / 200), view.time.width);
        gesture.last = point.x;
        this.#host.viewChanged();
        return;
      case "scalePrice": {
        const pane = view.pane(gesture.pane.id);
        if (!pane) return;
        pane.scale.auto = false;
        pane.scale.zoom(Math.exp((gesture.last - point.y) / 200));
        gesture.last = point.y;
        this.#host.viewChanged();
        return;
      }
      case "resizePanes":
        this.#resizePanes(gesture, point.y);
        return;
      case "drawing": {
        if (!gesture.moved && distance(gesture.from, point) < (isTouch(event) ? 6 : 2)) return;
        gesture.moved = true;
        this.#host.document.begin();
        this.#dragDrawing(gesture, point, event);
        return;
      }
      case "track":
        this.#hover(point, region?.kind === "plot" ? region.pane : undefined);
    }
  }

  #up(event: PointerEvent): void {
    const point = this.#point(event);
    clearTimeout(this.#longPress);
    this.#pointers.delete(event.pointerId);
    const placement = this.#placement;
    if (placement?.press) {
      const { at, before } = placement.press;
      this.#placement = { ...placement, press: null };
      // Press, drag and release draws in one motion; a press that placed a point and is released
      // without moving waits for the next click.
      const waits = placement.placed.length > (before?.placed.length ?? 0);
      const dragged = distance(at, point) > (isTouch(event) ? 10 : 5);
      if (dragged || !waits) this.#place(point, event);
      return;
    }
    const gesture = this.#gesture;
    this.#gesture = this.#pointers.size ? gesture : { kind: "idle" };
    if (gesture.kind === "pinch") {
      // The finger that stays goes on panning.
      const [rest] = this.#pointers.values();
      const pane = this.#host.view.main;
      if (rest) this.#gesture = { kind: "pan", from: rest, last: rest, pane, moved: true };
      return;
    }
    if (gesture.kind !== "pan" && gesture.kind !== "drawing") return;
    if (!gesture.moved) this.#click(gesture.from, gesture.pane, event);
    else if (gesture.kind === "drawing") {
      const { document, drawings } = this.#host;
      const { origin } = gesture;
      // Dragged back to where it was, there is nothing to undo.
      if (samePoints(origin.points, drawings.get(origin.id)?.points ?? [])) this.#putBack(origin);
      else document.commit();
    }
  }

  #cancel(event: PointerEvent): void {
    clearTimeout(this.#longPress);
    this.#pointers.delete(event.pointerId);
    this.#dropGesture();
  }

  #leave(event: PointerEvent): void {
    if (isTouch(event) || this.#gesture.kind !== "idle") return;
    this.hovered = null;
    this.#host.repaint();
    this.#host.crosshairChanged(null);
  }

  #click(point: Point, pane: Pane, event: PointerEvent): void {
    const { drawings, view, markers } = this.#host;
    const tolerance = isTouch(event) ? 12 : 4;
    const inside = { x: point.x, y: point.y - pane.top };
    if (!this.#hit(point, pane, isTouch(event))) drawings.select(null);
    const marker =
      pane.id === "main" && hitMarkers(markers, view.paneView(pane), inside, tolerance);
    if (marker) this.#host.markerClicked(marker);
    if (isTouch(event)) this.#host.crosshairChanged(null);
    // Whoever hears of the marker may open another market.
    if (view.bars.length) this.#host.clicked(point, pane);
  }

  #doubleClick(event: MouseEvent): void {
    const { view, drawings } = this.#host;
    if (drawings.tool || !view.bars.length) return;
    // One of its two presses placed a drawing.
    if (this.#pressesSincePlaced < 2) return;
    const point = this.#point(event);
    const region = view.region(point);
    if (region?.kind === "priceAxis") {
      region.pane.scale.auto = true;
      this.#host.viewChanged();
    } else if (region?.kind === "timeAxis") {
      view.time.resetZoom();
      this.#host.viewChanged();
    } else if (region?.kind === "plot") {
      this.#host.doubleClicked(this.#hit(point, region.pane, false)?.id ?? null);
    }
  }

  #wheel(event: WheelEvent): void {
    const { view, wheelZoom } = this.#host;
    // Trackpad pinches arrive as wheel events with ctrlKey.
    const pinch = event.ctrlKey || event.metaKey;
    if (
      !view.bars.length ||
      (!wheelZoom && !pinch && Math.abs(event.deltaY) >= Math.abs(event.deltaX))
    )
      return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
    const dx = event.deltaX * unit;
    const dy = event.deltaY * unit;
    const point = this.#point(event);
    if (Math.abs(dx) > Math.abs(dy)) view.time.pan(-dx);
    else {
      const limited = Math.max(-80, Math.min(80, dy));
      const x = Math.min(point.x, view.time.width);
      view.time.zoom(Math.exp(-limited * (pinch ? 0.01 : 0.0025)), x);
    }
    this.#host.viewChanged();
    // The pointer stands still, but over another bar.
    const region = view.region(point);
    if (region?.kind === "plot") this.#hover(point, region.pane);
  }

  #key(event: KeyboardEvent): void {
    // Keys typed into a field that a host or the default UI placed inside the chart are its own.
    if (event.target !== this.#host.element) return;
    const { drawings, document, view } = this.#host;
    const command = event.ctrlKey || event.metaKey;
    const key = shortcutKey(event);
    const zoom = (factor: number) => view.time.zoom(factor, view.time.width);
    // While a drawing is dragged only Escape counts: undo would pull it from under the pointer.
    if (this.#gesture.kind === "drawing" && key !== "escape") return;
    if (command && key === "z") {
      if (event.shiftKey) document.redo();
      else document.undo();
    } else if (command && key === "y") document.redo();
    else if (command || event.altKey) return;
    else if (key === "escape") {
      if (this.#gesture.kind === "drawing") this.#dropGesture();
      else if (this.#placement) this.#placement = null;
      else if (drawings.tool) drawings.setTool(null);
      else if (drawings.selected) drawings.select(null);
      // Nothing to leave here: the page may want to close the dialog around the chart.
      else return;
      this.#host.repaint();
    } else if (key === "delete" || key === "backspace") {
      const { selected } = drawings;
      if (!selected || drawings.get(selected)?.locked) return;
      drawings.remove(selected);
    } else {
      const step = view.time.barSpacing * (event.shiftKey ? 10 : 1);
      if (key === "arrowleft") view.time.pan(step);
      else if (key === "arrowright") view.time.pan(-step);
      else if (key === "+" || key === "=" || key === "arrowup") zoom(1.15);
      else if (key === "-" || key === "arrowdown") zoom(1 / 1.15);
      else if (key === "home") view.time.right = view.time.width / view.time.barSpacing - 1;
      else if (key === "end") view.time.scrollToEnd();
      else return;
      view.time.clamp();
      this.#host.viewChanged();
    }
    event.preventDefault();
  }

  /** `to`, moved onto the nearest multiple of 45° seen from `anchor`. */
  #straighten(pane: Pane, anchor: Anchor, to: Point): Point {
    const { view } = this.#host;
    const from = {
      x: view.time.x(view.anchorIndex(anchor.time)),
      y: pane.top + pane.scale.y(anchor.price),
    };
    const step = Math.PI / 4;
    const angle = Math.round(Math.atan2(to.y - from.y, to.x - from.x) / step) * step;
    const length = distance(from, to);
    return { x: from.x + Math.cos(angle) * length, y: from.y + Math.sin(angle) * length };
  }

  // Placing a drawing

  #press(point: Point, pane: Pane, event: PointerEvent): void {
    const { drawings, view } = this.#host;
    const begun = this.#placement;
    // Undo can take away the indicator whose pane it began on.
    const before = begun?.type === drawings.tool && view.pane(begun.pane) ? begun : null;
    const placement = before ?? {
      type: drawings.tool!,
      pane: pane.id,
      placed: [],
      cursor: this.#anchor(pane, point, event),
      press: null,
    };
    this.#placement = placement;
    // The last point waits for the release: until then a second finger can turn the press into a zoom.
    if (missingPoints(placement) > 1) this.#place(point, event);
    else this.#aim(point, event);
    this.#placement = { ...this.#placement, press: { at: point, before } };
  }

  /** Moves the free end of the drawing under construction to the pointer. */
  #aim(point: Point, event: PointerEvent): void {
    const placement = this.#placement!;
    const pane = this.#host.view.pane(placement.pane);
    if (!pane) return;
    const cursor = this.#anchor(pane, point, event, placement.placed.at(-1));
    this.#placement = { ...placement, cursor };
    this.#host.repaint();
  }

  #place(point: Point, event: PointerEvent): void {
    const { drawings, document } = this.#host;
    this.#aim(point, event);
    const placement = this.#placement!;
    const placed = [...placement.placed, placement.cursor];
    if (missingPoints(placement) > 1) {
      this.#placement = { ...placement, placed };
      return;
    }
    this.#placement = null;
    this.#pressesSincePlaced = 0;
    const drawing = this.#build({ ...placement, placed });
    document.drawings = [...document.drawings, drawing];
    if (!drawings.keepTool) {
      drawings.setTool(null);
      drawings.select(drawing.id);
    }
  }

  // Moving a drawing

  #dragDrawing(
    gesture: Extract<Gesture, { kind: "drawing" }>,
    point: Point,
    event: PointerEvent,
  ): void {
    const { view, drawings } = this.#host;
    const { origin, handle, from } = gesture;
    const pane = view.pane(origin.pane);
    if (!pane) return;
    if (handle !== null) {
      // Straightened as seen from the other end, for tools whose handles are their two ends.
      const twoEnds = origin.points.length === 2 && !drawingRegistry.get(origin.type)?.moveHandle;
      const fixed = twoEnds ? origin.points[1 - handle] : undefined;
      const to = this.#anchor(pane, point, event, fixed);
      drawings.update(origin.id, {
        points: moveHandle(origin, handle, to, view.drawingView(pane)),
      });
      return;
    }
    const bars = Math.round((point.x - from.x) / view.time.barSpacing);
    const dy = point.y - from.y;
    drawings.update(origin.id, {
      points: origin.points.map((anchor) => ({
        time: bars ? view.anchorTime(view.anchorIndex(anchor.time) + bars) : anchor.time,
        price: this.#roundPrice(pane, pane.scale.priceAt(pane.scale.y(anchor.price) + dy)),
      })),
    });
  }

  // Hover

  #hit(point: Point, pane: Pane, touch: boolean) {
    const { view, drawings } = this.#host;
    const shown = drawings.list.filter(
      (drawing) => drawing.pane === pane.id && !drawing.hidden && !this.#host.failed.has(drawing),
    );
    const inside = { x: point.x, y: point.y - pane.top };
    return hitDrawings(shown, drawings.selected, view.drawingView(pane), inside, touch ? 12 : 5);
  }

  #setHovered(region: Region | null, point: Point): void {
    const { element, drawings } = this.#host;
    const hit =
      region?.kind === "plot" && !drawings.tool ? this.#hit(point, region.pane, false) : null;
    if ((hit?.id ?? null) !== this.hovered) {
      this.hovered = hit?.id ?? null;
      this.#host.repaint();
    }
    const cursors = {
      plot: hit ? (hit.handle === null ? "pointer" : "grab") : "crosshair",
      priceAxis: "ns-resize",
      timeAxis: "ew-resize",
      separator: "row-resize",
    };
    element.style.cursor = region ? cursors[region.kind] : "default";
  }

  #hover(point: Point, pane: Pane | undefined): void {
    const { view, crosshairMode } = this.#host;
    if (!pane || !view.bars.length || crosshairMode === "hidden")
      return this.#host.crosshairChanged(null);
    const index = view.indexAt(point.x);
    const inside = point.y - pane.top;
    const bar = view.bars[index];
    const y =
      crosshairMode === "magnet" && bar && pane.id === "main" ? pane.scale.y(bar.close) : inside;
    this.#host.crosshairChanged({
      index,
      at: y >= 0 && y <= pane.height ? { pane: pane.id, y } : null,
    });
  }

  // Two fingers and separators

  #startPinch(): void {
    clearTimeout(this.#longPress);
    this.#dropGesture();
    const [a, b] = [...this.#pointers.values()] as [Point, Point];
    this.#gesture = { kind: "pinch", distance: distance(a, b), center: (a.x + b.x) / 2 };
  }

  #pinch(gesture: Extract<Gesture, { kind: "pinch" }>): void {
    const { view } = this.#host;
    const [a, b] = [...this.#pointers.values()];
    if (!a || !b) return;
    const next = Math.max(10, distance(a, b));
    const center = (a.x + b.x) / 2;
    view.time.pan(center - gesture.center);
    view.time.zoom(next / Math.max(10, gesture.distance), center);
    gesture.distance = next;
    gesture.center = center;
    this.#host.viewChanged();
  }

  /** Takes height from one neighbor and gives it to the other; the rest stay as they are. */
  #resizePanes(gesture: Extract<Gesture, { kind: "resizePanes" }>, y: number): void {
    const { above, below } = gesture;
    const total = above.height + below.height;
    if (total < MIN_PANE_HEIGHT * 2) return;
    const height = Math.min(
      total - MIN_PANE_HEIGHT,
      Math.max(MIN_PANE_HEIGHT, above.height + y - gesture.from),
    );
    this.#host.panesResized({ [above.id]: height, [below.id]: total - height });
  }
}
