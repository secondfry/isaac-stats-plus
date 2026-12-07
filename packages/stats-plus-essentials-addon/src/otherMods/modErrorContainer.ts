/** The callback a mod registered: an error container that wraps Function keeps the mod's own in Original (Yet Another Mod Error Container, secondfry/isaac-mod-error-container main.lua:32). */
// the Workshop original rewraps every Function and keeps no Original (Workshop main.lua:51-74)
// so under it the order check fails and the cap shows nothing
export function callbackOf(entry: { Function: unknown }): unknown {
  return (entry as { Original?: unknown }).Original ?? entry.Function;
}
