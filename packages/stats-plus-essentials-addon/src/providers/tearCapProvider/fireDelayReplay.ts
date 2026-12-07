import { CacheFlag, ModCallback } from "isaac-typescript-definitions";
import { callbackOf } from "~/otherMods/modErrorContainer";
import { SEWING_MACHINE_MOD_NAME } from "~/otherMods/sewingMachine";

// mods whose FIRE_DELAY code was checked safe to run again: an unchecked mod's extra runs could change its own state
// an unchecked mod that changes the delay makes the replay miss the final delay, so the cap shows UNKNOWN
// shortcut: an unchecked mod whose change binds only near the cap (a fire delay floor between the cap and the current delay) passes the self-check and is ignored; show UNKNOWN for any unchecked FIRE_DELAY callback if such a mod turns up
// shortcut: matched by Mod.Name, which another mod could share; match by the Mod table once a checked mod exposes one.
const CHECKED_MODS = new Set<string>([SEWING_MACHINE_MOD_NAME]);

interface FireDelayEntry { Mod: Mod, Function(this: Mod, player: EntityPlayer, flag: CacheFlag): unknown }

/** EVALUATE_CACHE entries the game runs for FIRE_DELAY, in order (resources/scripts/main.lua:61-63 param match). */
function fireDelayEntries(): FireDelayEntry[] {
  return Isaac.GetCallbacks(ModCallback.EVALUATE_CACHE, false).filter(
    ({ Param: param }) => param === undefined || param === -1 || param === CacheFlag.FIRE_DELAY,
  ) as unknown as FireDelayEntry[];
}

/** Runs the checked mods' FIRE_DELAY code on `delay` and returns the final MaxFireDelay; undefined when it cannot be trusted. */
export type FireDelayReplay = (delay: number) => number | undefined;

export type FireDelayReader = (player: EntityPlayer) => void;

export interface FireDelayReplayer {
  register(mod: Mod, onEngineDelay: FireDelayReader, onFinalDelay: FireDelayReader): () => void;
  replayFor(player: EntityPlayer, finalDelay: number): FireDelayReplay;
}

export function createFireDelayReplayer(): FireDelayReplayer {
  // every registered reader, for the order check
  const engineReaders = new Set<unknown>();
  const finalReaders = new Set<unknown>();
  // unobserved: a checked mod's callback could start another evaluation mid-replay; readers skip while one runs
  let replaying = false;

  function wrap(reader: FireDelayReader): (player: EntityPlayer, flag: CacheFlag) => void {
    return (player, flag) => {
      if (replaying || flag !== CacheFlag.FIRE_DELAY) {
        return;
      }

      reader(player);
    };
  }

  /** A callback before the engine reader or after the final reader makes the replay differ: ours must be first and last. */
  function isReplayOrderSafe(): boolean {
    const entries = fireDelayEntries();
    const first = entries[0];
    const last = entries[entries.length - 1];
    return first !== undefined && last !== undefined
      && engineReaders.has(callbackOf(first)) && finalReaders.has(callbackOf(last));
  }

  return {
    register(mod, onEngineDelay, onFinalDelay) {
      const engineReader = wrap(onEngineDelay);
      const finalReader = wrap(onFinalDelay);
      engineReaders.add(engineReader);
      finalReaders.add(finalReader);
      mod.AddPriorityCallback(ModCallback.EVALUATE_CACHE, math.mininteger, engineReader);
      mod.AddPriorityCallback(ModCallback.EVALUATE_CACHE, math.maxinteger, finalReader);
      return () => {
        engineReaders.delete(engineReader);
        finalReaders.delete(finalReader);
        mod.RemoveCallback(ModCallback.EVALUATE_CACHE, engineReader);
        mod.RemoveCallback(ModCallback.EVALUATE_CACHE, finalReader);
      };
    },

    replayFor(player, finalDelay) {
      return (delay) => {
        if (!isReplayOrderSafe()) {
          return undefined;
        }

        replaying = true;
        player.MaxFireDelay = delay;
        let result: number | undefined;
        try {
          // eslint-disable-next-line no-restricted-syntax
          for (const entry of fireDelayEntries().filter((e) => CHECKED_MODS.has(e.Mod.Name))) {
            // the game's call shape, resources/scripts/main.lua:73 `v.Function(v.Mod, ...)`; under an error container
            // Function is its pcall wrapper (Yet Another Mod Error Container main.lua:33-35), which logs and goes on as the game would
            if (entry.Function.call(entry.Mod, player, CacheFlag.FIRE_DELAY) !== undefined) {
              break;
            }
          }
          result = player.MaxFireDelay;
        } catch {
          // without Mod Error Container a mod's error reaches here
          result = undefined;
        }
        player.MaxFireDelay = finalDelay;
        replaying = false;
        return result;
      };
    },
  };
}
