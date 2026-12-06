/**
 * Copies a per-player list with `value` at `playerIndex`, filling any gap below it.
 * Players can mount out of order; a hole would make Lua's `#`, map and json.encode drop or shift entries.
 */
export function withPlayerEntry<T>(list: readonly T[], playerIndex: number, value: T, filler: () => T): T[] {
  const copy = Array.from(list);
  while (copy.length < playerIndex) {
    copy.push(filler());
  }

  copy[playerIndex] = value;
  return copy;
}
