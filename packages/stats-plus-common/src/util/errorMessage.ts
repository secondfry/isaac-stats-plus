/** Lua errors are strings and a throw can carry any value; only Error has `message`. */
export function errorMessage(e: unknown, encode: (value: unknown) => string): string {
  if (e instanceof Error) {
    return e.message;
  }

  return (typeof e === "string") ? e : encode(e);
}
