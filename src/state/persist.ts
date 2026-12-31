/** Anything with a state: a `Chart`, or a `ChartLayout` such as `workspace.layout`. */
export interface Stateful<S> {
  getState(): S;
  setState(state: unknown): void;
  on(event: "stateChange" | "destroy", listener: () => void): () => void;
}

/** Where the host keeps states: browser storage, a backend, a user account. */
export interface StateStore<S> {
  /** The saved state, or null when there is none yet. Throw or reject when it cannot be read. */
  load(): unknown;
  save(state: S): void | Promise<void>;
}

export interface PersistOptions {
  /** Milliseconds without changes before saving. */
  delay?: number;
  /** A saved state could not be loaded, restored or saved. The chart goes on without it. */
  onError?: (error: unknown) => void;
}

/**
 * Restores the saved state, then saves after every change, one save at a time. Resolves once
 * restoring is done, with a function that saves what is pending and stops. Destroying the chart does
 * the same.
 *
 * When `load` fails nothing is saved either: what is stored may be fine and must not be replaced by
 * a chart that never saw it. A stored state that loads but is not valid is reported and replaced.
 */
export const persist = async <S>(
  target: Stateful<S>,
  store: StateStore<S>,
  { delay = 500, onError = console.error }: PersistOptions = {},
): Promise<() => void> => {
  let latest: S | null = null;
  let timer = 0;
  let phase: "loading" | "running" | "stopped" = "loading";
  let saving = false;
  const save = async () => {
    clearTimeout(timer);
    // The save under way picks up `latest` when it is done.
    if (saving) return;
    saving = true;
    while (latest !== null) {
      const state = latest;
      latest = null;
      try {
        // A store that saves at once is done before the page is gone.
        const pending = store.save(state);
        if (pending) await pending;
      } catch (error) {
        onError(error);
      }
    }
    saving = false;
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void save(), delay);
  };
  const leavePage = () => {
    // The page may come back from the cache, with a save still under way.
    if (latest === null) return;
    // There is no time left to wait for it.
    saving = false;
    void save();
  };
  const offChange = target.on("stateChange", () => {
    latest = target.getState();
    if (phase === "running") schedule();
  });
  const stop = () => {
    if (phase === "loading") latest = null;
    phase = "stopped";
    offChange();
    offDestroy();
    removeEventListener("pagehide", leavePage);
    void save();
  };
  const offDestroy = target.on("destroy", stop);
  const isStopped = () => phase === "stopped";

  let saved: unknown;
  try {
    saved = await store.load();
  } catch (error) {
    onError(error);
    stop();
    return stop;
  }
  if (isStopped()) return stop;
  if (saved) {
    try {
      target.setState(saved);
    } catch (error) {
      onError(error);
    }
    latest = null;
  }
  phase = "running";
  // Changes made while a slow store was loading.
  if (latest !== null) schedule();
  addEventListener("pagehide", leavePage);
  return stop;
};

/** Keeps a state in `localStorage` under `key`. */
export const localStorageStore = (key: string): StateStore<unknown> => ({
  load() {
    const text = localStorage.getItem(key);
    if (text === null) return null;
    try {
      return JSON.parse(text);
    } catch {
      // Damaged for good. As plain text it is refused, reported and then replaced.
      return text;
    }
  },
  save: (state) => localStorage.setItem(key, JSON.stringify(state)),
});
