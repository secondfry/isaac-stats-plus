import { CacheFlag, ModCallback } from "isaac-typescript-definitions";
import { callbackOf } from "~/otherMods/modErrorContainer";

/** Runs every mod's FIRE_DELAY code on `delay` and returns the final MaxFireDelay; undefined when it cannot be trusted. */
export type FireDelayReplay = (delay: number) => number | undefined;

export type FireDelayReader = (player: EntityPlayer) => void;

export interface FireDelayReplayer {
  register(mod: Mod, onEngineDelay: FireDelayReader, onFinalDelay: FireDelayReader): () => void;
  replayFor(player: EntityPlayer, finalDelay: number): FireDelayReplay;
}

export function createFireDelayReplayer(): FireDelayReplayer {
  // every registered reader; a replay re-runs all of them, so they skip while it runs
  const engineReaders = new Set<unknown>();
  const finalReaders = new Set<unknown>();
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
    let first: unknown;
    let last: unknown;
    // eslint-disable-next-line no-restricted-syntax
    for (const entry of Isaac.GetCallbacks(ModCallback.EVALUATE_CACHE, false)) {
      const param = entry.Param;
      if (param === undefined || param === -1 || param === CacheFlag.FIRE_DELAY) {
        const fn = callbackOf(entry);
        first ??= fn;
        last = fn;
      }
    }
    return engineReaders.has(first) && finalReaders.has(last);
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
          Isaac.RunCallbackWithParam(ModCallback.EVALUATE_CACHE, CacheFlag.FIRE_DELAY, player, CacheFlag.FIRE_DELAY);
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
