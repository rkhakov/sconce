import type { Bar, BarInput, Datafeed, SymbolInfo, Timeframe } from "../types";
import { checkPriceFormat } from "../view/format";
import { normalizeBars } from "./bars";
import { lastAtOrBefore } from "./time-index";
import { zoneOffset } from "./timezone";

export type MarketStatus =
  { kind: "idle" } | { kind: "loading" } | { kind: "ready" } | { kind: "error"; error: Error };

/** How the bars changed, so that the view can stay where it was. */
export type BarsChange =
  | { kind: "reset" }
  /**
   * The same series with other ends. `prepended` counts the bars added at the start; it is negative
   * when some were dropped there.
   */
  | { kind: "extend"; prepended: number }
  /** One bar has new values. */
  | { kind: "update" };

interface MarketListener {
  bars(change: BarsChange): void;
  /** Least milliseconds between two live updates of the same bar. The ones between are merged. */
  tickInterval(): number;
  status(status: MarketStatus): void;
  info(info: SymbolInfo): void;
  error(error: Error): void;
}

/** What a running feed needs to page and to stop. */
interface Session {
  feed: Datafeed;
  symbol: string;
  timeframe: Timeframe;
  abort: AbortController;
  older: "available" | "loading" | "none";
  unsubscribe?: () => void;
}

const PAGE = 1000;

export const toError = (cause: unknown): Error =>
  cause instanceof Error ? cause : new Error(String(cause));

/** Every paint would trip over a wrong zone. */
const checkInfo = ({ timezone, priceFormat }: SymbolInfo): void => {
  // Throws for what is not an IANA zone, such as "NYSE".
  if (timezone) zoneOffset(0, timezone);
  if (priceFormat) checkPriceFormat(priceFormat);
};

/** Bars of one symbol and timeframe, filled by a datafeed or by the host. */
export class Market {
  bars: Bar[] = [];
  /** Grows with every change to `bars`. */
  version = 0;
  status: MarketStatus = { kind: "idle" };
  readonly #listener: MarketListener;
  /** Null without a feed. */
  #session: Session | null = null;
  #lastTick = -Infinity;
  /** Timer of an update that was held back. */
  #heldTick: ReturnType<typeof setTimeout> | undefined;

  constructor(listener: MarketListener) {
    this.#listener = listener;
  }

  /** Whether the feed may have bars before the first one. */
  get hasOlder(): boolean {
    return this.#session !== null && this.#session.older !== "none";
  }

  /** Starts over with a feed: loads the newest page, then subscribes to updates. */
  open(feed: Datafeed, symbol: string, timeframe: Timeframe): void {
    this.close();
    const session: Session = {
      feed,
      symbol,
      timeframe,
      abort: new AbortController(),
      older: "loading",
    };
    this.#session = session;
    this.#change([], { kind: "reset" });
    this.#setStatus({ kind: "loading" });
    // Listeners may have moved on to another market already.
    if (session.abort.signal.aborted) return;
    void this.#resolve(session);
    void this.#start(session);
  }

  async #resolve({ feed, symbol, abort }: Session): Promise<void> {
    try {
      const info = await feed.resolveSymbol?.(symbol);
      if (info) checkInfo(info);
      if (info && !abort.signal.aborted) this.#listener.info(info);
    } catch (cause) {
      if (!abort.signal.aborted) this.#listener.error(toError(cause));
    }
  }

  async #start(session: Session): Promise<void> {
    const { feed, symbol, timeframe, abort } = session;
    let bars: Bar[] | null;
    try {
      bars = await this.#page(session);
    } catch (cause) {
      if (!abort.signal.aborted) this.#setStatus({ kind: "error", error: toError(cause) });
      return;
    }
    if (!bars) return;
    this.#change(bars, { kind: "reset" });
    if (abort.signal.aborted) return;
    this.#setStatus({ kind: "ready" });
    if (abort.signal.aborted) return;
    try {
      session.unsubscribe = feed.subscribe?.({ symbol, timeframe }, (bar) => {
        if (!abort.signal.aborted) this.update(bar);
      });
    } catch (cause) {
      this.#listener.error(toError(cause));
    }
    // A feed may send a bar while it subscribes, and a listener may move on because of it.
    if (abort.signal.aborted) this.#unsubscribe(session);
  }

  /** What a feed returned may throw, or be the promise of an async `subscribe`. */
  #unsubscribe({ unsubscribe }: Session): void {
    try {
      unsubscribe?.();
    } catch (cause) {
      this.#listener.error(toError(cause));
    }
  }

  /** Asks the feed for the page before the first bar. Does nothing while one is on its way. */
  async loadOlder(): Promise<void> {
    const session = this.#session;
    if (session?.older !== "available" || !this.bars.length) return;
    let older: Bar[] | null;
    try {
      older = await this.#page(session, this.bars[0]!.time);
    } catch (cause) {
      if (session.abort.signal.aborted) return;
      // Stop paging until the host reloads, rather than ask again on every frame.
      session.older = "none";
      this.#listener.error(toError(cause));
      return;
    }
    if (older?.length)
      this.#change(older.concat(this.bars), { kind: "extend", prepended: older.length });
  }

  /** One page from the feed, or null when the session ended meanwhile. */
  async #page(session: Session, before?: number): Promise<Bar[] | null> {
    const { feed, symbol, timeframe, abort } = session;
    session.older = "loading";
    const page = await feed.getBars({
      symbol,
      timeframe,
      limit: PAGE,
      signal: abort.signal,
      ...(before === undefined ? {} : { before }),
    });
    if (abort.signal.aborted) return null;
    const bars = this.#clean(page.bars).filter((bar) => before === undefined || bar.time < before);
    // A page with nothing older in it is the end, whatever the feed says.
    session.older = page.hasMore && bars.length ? "available" : "none";
    return bars;
  }

  /** Replaces every bar with data from the host, which takes over from a feed. */
  set(input: readonly BarInput[]): void {
    this.close();
    const previous = this.bars;
    const bars = this.#clean(input);
    this.#change(bars, compare(previous, bars));
    this.#setStatus({ kind: "ready" });
  }

  /**
   * One live bar. The time of a known bar replaces it, a later time appends. A time that falls
   * between known bars is ignored: the feed owns history.
   */
  update(input: BarInput): void {
    const [bar] = this.#clean([input]);
    if (!bar) return;
    const { bars } = this;
    const index = lastAtOrBefore(bars, bar.time);
    if (index >= 0 && bars[index]!.time === bar.time) {
      bars[index] = bar;
      const wait = this.#lastTick + this.#listener.tickInterval() - performance.now();
      if (wait <= 0) this.#tick();
      else this.#heldTick ||= setTimeout(() => this.#tick(), wait);
    } else if (index === bars.length - 1) {
      bars.push(bar);
      this.#change(bars, bars.length === 1 ? { kind: "reset" } : { kind: "extend", prepended: 0 });
    }
  }

  #tick(): void {
    this.#lastTick = performance.now();
    this.#change(this.bars, { kind: "update" });
  }

  close(): void {
    clearTimeout(this.#heldTick);
    this.#heldTick = undefined;
    const session = this.#session;
    if (!session) return;
    this.#session = null;
    session.abort.abort();
    this.#unsubscribe(session);
  }

  clear(): void {
    this.close();
    this.#change([], { kind: "reset" });
    this.#setStatus({ kind: "idle" });
  }

  #clean(input: readonly BarInput[]): Bar[] {
    const { bars, dropped } = normalizeBars(input);
    if (dropped) this.#listener.error(new Error(`Ignored ${dropped} bars with invalid values`));
    return bars;
  }

  #change(bars: Bar[], change: BarsChange): void {
    clearTimeout(this.#heldTick);
    this.#heldTick = undefined;
    this.bars = bars;
    this.version += 1;
    this.#listener.bars(change);
  }

  #setStatus(status: MarketStatus): void {
    this.status = status;
    this.#listener.status(status);
  }
}

/** Recognizes a list that continues the previous one at either end, as replay and paging do. */
const compare = (previous: readonly Bar[], next: readonly Bar[]): BarsChange => {
  const before = previous[0]?.time;
  const after = next[0]?.time;
  if (before === undefined || after === undefined) return { kind: "reset" };
  const shift = after <= before ? lastAtOrBefore(next, before) : -lastAtOrBefore(previous, after);
  const same = shift >= 0 ? next[shift]?.time === before : previous[-shift]?.time === after;
  if (!same) return { kind: "reset" };
  return { kind: "extend", prepended: shift };
};
