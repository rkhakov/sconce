import { timeframeMs, type Bar, type Datafeed, type SymbolInfo, type Timeframe } from "svechka";

/** Made-up markets. Prices are a function of time, so every timeframe tells the same story. */
const MARKETS: (SymbolInfo & { base: number; volatility: number })[] = [
  { symbol: "BTCUSDT", name: "Bitcoin / Tether", type: "crypto", base: 64_000, volatility: 1 },
  { symbol: "ETHUSDT", name: "Ethereum / Tether", type: "crypto", base: 3_200, volatility: 1.2 },
  { symbol: "SOLUSDT", name: "Solana / Tether", type: "crypto", base: 145, volatility: 1.6 },
  { symbol: "EURUSD", name: "Euro / US Dollar", type: "forex", base: 1.08, volatility: 0.12 },
  { symbol: "XAUUSD", name: "Gold / US Dollar", type: "metal", base: 2_350, volatility: 0.3 },
  { symbol: "ACME", name: "Acme Corporation", type: "stock", base: 182, volatility: 0.6 },
];

const MINUTE = 60_000;

const hash = (seed: number, n: number): number => {
  let h = Math.imul(seed ^ (n | 0), 0x9e3779b1) ^ Math.floor(n / 2 ** 32);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
};

/** Smooth noise at periods from a minute to four years; amplitude grows like a random walk. */
const logPrice = (seed: number, time: number): number => {
  let sum = 0;
  for (let octave = 0; octave < 21; octave += 1) {
    const period = MINUTE * 2 ** octave;
    const at = time / period;
    const cell = Math.floor(at);
    const share = at - cell;
    const smooth = share * share * (3 - 2 * share);
    const a = hash(seed + octave * 7919, cell);
    const b = hash(seed + octave * 7919, cell + 1);
    sum += (a + (b - a) * smooth - 0.5) * Math.sqrt(2 ** octave) * 0.0011;
  }
  return sum;
};

const marketOf = (symbol: string) => {
  const market = MARKETS.find((candidate) => candidate.symbol === symbol);
  if (!market) throw new Error(`Unknown symbol ${symbol}`);
  return { ...market, seed: MARKETS.indexOf(market) * 104_729 + 11 };
};

const barAt = (symbol: string, time: number, length: number, until = time + length): Bar => {
  const { base, volatility, seed } = marketOf(symbol);
  const digits = base < 10 ? 5 : 2;
  const price = (at: number) =>
    Number((base * Math.exp(logPrice(seed, at) * volatility)).toFixed(digits));
  const samples = Array.from({ length: 9 }, (_, i) => price(time + ((until - time) * i) / 8));
  const [open, close] = [samples[0]!, samples[8]!];
  const activity = Math.abs(close - open) / open + 0.002 * hash(seed, time / length);
  return {
    time,
    open,
    close,
    high: Math.max(...samples),
    low: Math.min(...samples),
    volume: Math.round((activity * 4e8 * Math.sqrt(length / MINUTE)) / Math.sqrt(base)),
  };
};

const start = (time: number, timeframe: Timeframe): number => {
  const length = timeframeMs(timeframe);
  return Math.floor(time / length) * length;
};

export const demoBars = (
  symbol: string,
  timeframe: Timeframe,
  count: number,
  before = Date.now(),
): Bar[] => {
  const length = timeframeMs(timeframe);
  const last = start(before - 1, timeframe);
  return Array.from({ length: count }, (_, i) => {
    const time = last - (count - 1 - i) * length;
    return barAt(symbol, time, length, Math.min(time + length, before));
  });
};

/** Implements the whole Datafeed interface without a server. */
export const demoFeed: Datafeed = {
  async getBars({ symbol, timeframe, before, limit }) {
    return { bars: demoBars(symbol, timeframe, limit, before), hasMore: true };
  },
  subscribe({ symbol, timeframe }, onBar) {
    const timer = setInterval(() => {
      const now = Date.now();
      onBar(barAt(symbol, start(now, timeframe), timeframeMs(timeframe), now));
    }, 1000);
    return () => clearInterval(timer);
  },
  async resolveSymbol(symbol) {
    const { base, volatility: _, seed: __, ...info } = marketOf(symbol);
    const digits = base < 10 ? 5 : 2;
    return { ...info, priceFormat: { precision: digits, minMove: 10 ** -digits } };
  },
  async searchSymbols(query) {
    const text = query.toLowerCase();
    const begins = ({ symbol }: SymbolInfo) => Number(symbol.toLowerCase().startsWith(text));
    return MARKETS.filter(({ symbol, name }) =>
      `${symbol} ${name}`.toLowerCase().includes(text),
    ).sort((a, b) => begins(b) - begins(a));
  },
};
