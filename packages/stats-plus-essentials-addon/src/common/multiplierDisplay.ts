/** @noSelfInFile */
// The API calls display callbacks with `this: void`; Lua must not expect a self argument.
import { toFixedFormatted } from "@isaac-stats-plus/common";

export const NEUTRAL_MULTIPLIER = 1 as number;

/** Value text shared by the multiplier providers: `x1.23`. */
export function formatMultiplier(multiplier: number): string {
  return `x${toFixedFormatted(multiplier, 2)}`;
}

/** Change shared by the multiplier providers: next / prev, shown unless neutral. */
export const multiplierChange = {
  compute: (prev: number, next: number): number | undefined => ((next === prev) ? undefined : (next / prev)),
  isPositive: (multiplier: number): boolean => (multiplier > 1),
  format: (multiplier: number): string | undefined => (
    (multiplier === NEUTRAL_MULTIPLIER) ? undefined : formatMultiplier(multiplier)
  ),
};
