/** Typed events. Listeners run synchronously, in the order they were added. */
export class Emitter<Events> {
  readonly #listeners = new Map<keyof Events, Set<(payload: never) => void>>();

  /** Returns the function that removes the listener. */
  on<K extends keyof Events>(event: K, listener: (payload: Events[K]) => void): () => void {
    let set = this.#listeners.get(event);
    if (!set) this.#listeners.set(event, (set = new Set()));
    set.add(listener);
    return () => void set.delete(listener);
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    const set = this.#listeners.get(event);
    if (!set) return;
    for (const listener of [...set])
      // One before it may have removed it.
      if (set.has(listener)) (listener as (payload: Events[K]) => void)(payload);
  }

  clear(): void {
    for (const set of this.#listeners.values()) set.clear();
  }
}
