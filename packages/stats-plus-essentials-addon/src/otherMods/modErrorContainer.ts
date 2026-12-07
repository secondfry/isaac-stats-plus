/**
 * The callback a mod registered: Mod Error Container wraps Function and keeps the mod's own in Original (main.lua:31-32, `entry.Original = entry.Function`).
 */
// the Workshop original wraps through AddPriorityCallback with GetEncapsulatedFunc and rewraps every entry's Function in Unfuck(), keeping no Original (Workshop main.lua:51-74), so under it the order check always fails and the cap shows nothing.
export function callbackOf(entry: { Function: unknown }): unknown {
  return (entry as { Original?: unknown }).Original ?? entry.Function;
}
