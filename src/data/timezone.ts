const WEEK = 7 * 86_400_000;

/** Offsets of one week: `before` applies until `change`, `after` from then on. */
interface OffsetBlock {
  before: number;
  change: number;
  after: number;
}

/**
 * The instant in `(from, to]` from which the offset is the one at `to`. The offsets at both ends
 * must differ.
 */
export const findOffsetChange = (
  from: number,
  to: number,
  offsetAt: (time: number) => number,
): number => {
  const target = offsetAt(to);
  // Clocks change on whole seconds.
  let low = Math.floor(from / 1000);
  let high = Math.floor(to / 1000);
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (offsetAt(middle * 1000) === target) high = middle;
    else low = middle;
  }
  return high * 1000;
};

const createOffsetLookup = (zone: string): ((time: number) => number) => {
  const format = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longOffset" });
  // Ends in "GMT", "GMT+05:30" or, for dates before standard time, "GMT-04:56:02".
  const read = (time: number): number => {
    const match = /GMT([+-])(\d+):(\d+)(?::(\d+))?$/.exec(format.format(time));
    if (!match) return 0;
    const [, sign, hours, minutes, seconds = 0] = match;
    const total = (Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)) * 1000;
    return sign === "-" ? -total : total;
  };
  // Asking Intl is slow, so it is asked once a week. No zone ever changed its clocks twice within
  // one of these weeks.
  const blocks = new Map<number, OffsetBlock>();
  return (time) => {
    const index = Math.floor(time / WEEK);
    let block = blocks.get(index);
    if (!block) {
      const start = index * WEEK;
      const end = start + WEEK;
      const before = blocks.get(index - 1)?.after ?? read(start);
      const after = read(end);
      block = {
        before,
        change: before === after ? end : findOffsetChange(start, end, read),
        after,
      };
      blocks.set(index, block);
    }
    return time < block.change ? block.before : block.after;
  };
};

const lookups = new Map<string, (time: number) => number>();

/** Milliseconds to add to UTC to get the local wall time in an IANA zone. */
export const zoneOffset = (time: number, zone: string): number => {
  if (zone === "UTC") return 0;
  let lookup = lookups.get(zone);
  if (!lookup) lookups.set(zone, (lookup = createOffsetLookup(zone)));
  return lookup(time);
};

/** The local date and clock at `time`, as if they were UTC. */
export const wallTime = (time: number, zone: string): number => time + zoneOffset(time, zone);
