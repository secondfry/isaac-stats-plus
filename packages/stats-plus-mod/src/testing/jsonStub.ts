// Stands in for the game's Lua `json` module in tests.
export function encode(value: unknown): string {
  return JSON.stringify(value);
}

export function decode(encoded: string): unknown {
  return JSON.parse(encoded);
}
