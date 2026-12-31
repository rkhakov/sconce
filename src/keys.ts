/**
 * The key of a shortcut in lower case. On a Russian or a Greek layout Ctrl+Z arrives as "я" or "ζ",
 * so a letter that is not a Latin one counts as the letter on the same key.
 */
export const shortcutKey = ({ key, code }: KeyboardEvent): string => {
  const typed = key.toLowerCase();
  const [, letter] = /^Key([A-Z])$/.exec(code) ?? [];
  return letter && !/^[a-z]$/.test(typed) ? letter.toLowerCase() : typed;
};
