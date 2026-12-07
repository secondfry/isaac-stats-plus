/**
 * The callback a mod registered: Mod Error Container wraps Function and keeps the mod's own in Original (main.lua:31-32, `entry.Original = entry.Function`).
 */
// unobserved: the Workshop original wraps at AddCallback without Original; under it the order check may fail and the cap show nothing.
export function callbackOf(entry: { Function: unknown }): unknown {
  return (entry as { Original?: unknown }).Original ?? entry.Function;
}
