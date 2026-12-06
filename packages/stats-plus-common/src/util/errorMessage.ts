/** Lua's own errors and engine errors arrive as strings (engine: seen on v1.9.7.20); a throw can carry any value; only Error has `message`. */
export function errorMessage(e: unknown, encode: (value: unknown) => string): string {
  if (e instanceof Error) {
    return e.message;
  }

  return (typeof e === "string") ? e : encode(e);
}
