/** Keeps the first position of each key and the last value, like a Map built from the entries. */
export function uniqueBy<T>(items: readonly T[], key: (item: T) => string): T[] {
  const byKey = new Map<string, T>();
  items.forEach((item) => byKey.set(key(item), item));
  return Array.from(byKey.values());
}
