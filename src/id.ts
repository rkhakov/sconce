/** Unique within a saved document. `crypto.randomUUID` is missing on plain http pages. */
export const createId = (): string =>
  Math.random().toString(36).slice(2, 8) + Date.now().toString(36);
