/**
 * Translations keyed by the English text, `{name}` marking values. A text without an entry stays
 * English, so labels of custom indicators and drawings can be added to the same table.
 */
export type Messages = Readonly<Record<string, string>>;

export type Translate = (
  text: string,
  values?: Readonly<Record<string, string | number>>,
) => string;

export const translator =
  (messages: Messages = {}): Translate =>
  (text, values = {}) =>
    (messages[text] ?? text).replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ""));
