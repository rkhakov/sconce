/** Named definitions that saved state refers to by `type`. */
export interface Registry<T extends { type: string }> {
  /** Adds a definition, or replaces the one with the same type. */
  register(definition: T): void;
  get(type: string): T | undefined;
  list(): readonly T[];
}

export const createRegistry = <T extends { type: string }>(builtin: readonly T[]): Registry<T> => {
  const definitions = new Map(builtin.map((definition) => [definition.type, definition]));
  return {
    register: (definition) => void definitions.set(definition.type, definition),
    get: (type) => definitions.get(type),
    list: () => [...definitions.values()],
  };
};
