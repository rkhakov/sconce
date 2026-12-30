import { isIntraday, parseTimeframe } from "../data/timeframe";
import type { Bar, PriceFormat, Timeframe } from "../types";

/** Decimal places of a price, not counting digits that are only floating point noise. */
const decimalsOf = (price: number): number => {
  // Many feeds store prices in single precision, where 259.15 arrives as 259.1499938964844.
  const noise = Math.abs(price) * (Math.fround(price) === price ? 6e-8 : 1e-11);
  // Eight digits are plenty for a price; the rest is an average or an adjustment, not a quote.
  const magnitude = price === 0 ? 0 : Math.floor(Math.log10(Math.abs(price)));
  const most = Math.min(12, Math.max(2, 7 - magnitude));
  let decimals = 0;
  while (decimals < most && Math.abs(Number(price.toFixed(decimals)) - price) > noise) {
    decimals += 1;
  }
  return decimals;
};

/** The decimals that recent prices use: 2 to 12, or none for whole prices above 1000. */
export const inferPriceFormat = (bars: readonly Bar[]): PriceFormat => {
  const prices = bars.slice(-300).flatMap(({ open, high, low, close }) => [open, high, low, close]);
  const used = Math.max(0, ...prices.map(decimalsOf));
  const whole = used === 0 && prices.length > 0 && prices.every((price) => price > 1000);
  const precision = whole ? 0 : Math.max(2, used);
  return { precision, minMove: Number(`1e-${precision}`) };
};

/** Throws for a price step of 0, which would leave drawings without a price, and the like. */
export const checkPriceFormat = (format: PriceFormat): void => {
  const { precision, minMove } = format;
  if (!(minMove > 0 && precision >= 0 && precision <= 20))
    throw new Error(`Invalid price format ${JSON.stringify(format)}`);
};

const numberFormats = new Map<string, Intl.NumberFormat>();
const numberFormat = (locale: string, precision: number | "compact"): Intl.NumberFormat => {
  const key = `${locale} ${precision}`;
  let format = numberFormats.get(key);
  if (!format) {
    format = new Intl.NumberFormat(
      locale,
      precision === "compact"
        ? {
            notation: "compact",
            maximumSignificantDigits: 3,
            // German has no short form for thousands. Without these two, 1234 would become 1230.
            maximumFractionDigits: 0,
            roundingPriority: "morePrecision",
          }
        : {
            minimumFractionDigits: precision,
            maximumFractionDigits: precision,
            // No "-0.00".
            signDisplay: "negative",
          },
    );
    numberFormats.set(key, format);
  }
  return format;
};

/** `1,234.50`, with the separators of `locale`. */
export const formatPrice = (price: number, precision: number, locale: string): string =>
  numberFormat(locale, precision).format(price);

/** Three digits and a magnitude, such as `1.23M`. For volume. */
export const formatCompact = (value: number, locale: string): string =>
  numberFormat(locale, "compact").format(value);

const CLOCK = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } as const;
const CLOCK_SECONDS = { ...CLOCK, second: "2-digit" } as const;
const MONTH = { month: "short", year: "numeric" } as const;
const DATE = { weekday: "short", day: "numeric", ...MONTH } as const;

const DATE_STYLES = {
  year: { year: "numeric" },
  month: { month: "short" },
  day: { day: "numeric" },
  clock: CLOCK,
  clockSeconds: CLOCK_SECONDS,
  fullMonth: MONTH,
  fullDate: DATE,
  fullClock: { ...DATE, ...CLOCK },
  fullClockSeconds: { ...DATE, ...CLOCK_SECONDS },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

type DateStyle = keyof typeof DATE_STYLES;

const dateFormats = new Map<string, Intl.DateTimeFormat>();

/** A date or clock time as `locale` writes it, in `zone`. */
export const formatDate = (
  time: number,
  style: DateStyle,
  zone: string,
  locale: string,
): string => {
  const key = `${locale} ${zone} ${style}`;
  let format = dateFormats.get(key);
  if (!format) {
    // The axis is divided by Gregorian months, which other calendars would name wrongly.
    const calendar = "gregory";
    format = new Intl.DateTimeFormat(locale, { ...DATE_STYLES[style], timeZone: zone, calendar });
    dateFormats.set(key, format);
  }
  return format.format(time);
};

/** The crosshair's time label. Has a clock only on intraday charts and seconds only on `s` ones. */
export const formatCrosshairTime = (
  time: number,
  timeframe: Timeframe,
  zone: string,
  locale: string,
): string => {
  const { unit } = parseTimeframe(timeframe);
  const style =
    unit === "M"
      ? "fullMonth"
      : unit === "s"
        ? "fullClockSeconds"
        : isIntraday(timeframe)
          ? "fullClock"
          : "fullDate";
  return formatDate(time, style, zone, locale);
};
