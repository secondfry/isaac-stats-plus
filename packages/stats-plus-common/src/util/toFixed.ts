export function toFixed(value: number, digits: number): number {
  const EPSILON = 1e-8;

  return Math.trunc(value * 10 ** digits + EPSILON) / 10 ** digits;
}
