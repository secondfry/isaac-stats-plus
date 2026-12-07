import type * as StatsPlusAPI from "@isaac-stats-plus/api";
import {
  CacheFlag,
  Challenge,
  CollectibleType,
  EntityType,
  FamiliarVariant,
  ModCallback,
  PlayerVariant,
} from "isaac-typescript-definitions";
import { toFixedFormatted } from "@isaac-stats-plus/common";
import { TEAR_CAP_PROVIDER_ID } from "~/essentialsAddonConstants";
import { throttle } from "~/throttle";
import { withPlayerEntry } from "~/common/withPlayerEntry";
import {
  capTears,
  fireDelayToTears,
  isFormulaKnown,
  isSameDelay,
  tearsToFireDelay,
  readTearCap,
  type TearCap,
  type TearFacts,
} from "~/providers/tearCapProvider/tearCapFormula";

function readTearFacts(player: EntityPlayer, usedD8: boolean): TearFacts {
  const effects = player.GetEffects();
  return {
    playerType: player.GetPlayerType(),
    isCoopBabyOrGhost: player.Variant !== PlayerVariant.PLAYER || player.IsCoopGhost(),
    inChallenge: Isaac.GetChallenge() !== Challenge.NULL,
    usedD8,
    collectibleNum: (id) => player.GetCollectibleNum(id),
    collectibleEffectNum: (id) => effects.GetCollectibleEffectNum(id),
    nullEffectNum: (id) => effects.GetNullEffectNum(id),
    trinketMultiplier: (id) => player.GetTrinketMultiplier(id),
    hasTrinketEffect: (id) => effects.HasTrinketEffect(id),
    hasWeapon: (weapon) => player.HasWeaponType(weapon),
  };
}

/** Adds one Sad Onion: if MaxFireDelay does not move, the player is at the cap (observed in game, J514). */
function probeIsAtCap(player: EntityPlayer): boolean {
  const before = player.MaxFireDelay;
  player.AddCollectible(CollectibleType.SAD_ONION, 0, false);
  const after = player.MaxFireDelay;
  player.RemoveCollectible(CollectibleType.SAD_ONION);
  return isSameDelay(before, after);
}

/** Runs every mod's FIRE_DELAY code on `delay` and returns the final MaxFireDelay; undefined when it cannot be trusted. */
export type FireDelayReplay = (delay: number) => number | undefined;

interface SewnApi {
  IsUltra?(data: unknown): boolean;
}

/**
 * Sewing Machine's Ultra Paschal Candle queues a tears-up on the live stat per evaluation: replays drove MaxFireDelay negative (J514).
 * shortcut: the one mod known to act per call is named here, add others as they show.
 */
function ownsUltraPaschalCandle(player: EntityPlayer): boolean {
  // the global is absent without Sewing Machine
  const sewn = (globalThis as { Sewn_API?: SewnApi }).Sewn_API;
  if (sewn?.IsUltra === undefined) {
    return false;
  }

  const hash = GetPtrHash(player);
  // eslint-disable-next-line no-restricted-syntax
  for (const entity of Isaac.FindByType(EntityType.FAMILIAR, FamiliarVariant.PASCHAL_CANDLE)) {
    const familiar = entity.ToFamiliar();
    const data = familiar?.GetData() as { Sewn_Init?: unknown } | undefined;
    if (familiar !== undefined && GetPtrHash(familiar.Player) === hash
      && data?.Sewn_Init !== undefined && sewn.IsUltra(data)) {
      return true;
    }
  }
  return false;
}

/** Follows other mods: the cap is what their code makes of the cap delay, checked by replaying the engine delay back to the final one. */
function followMods(capDelay: number, engineDelay: number, finalDelay: number, replay: FireDelayReplay): TearCap {
  // cap first, engine delay last: Samael stores the current delay at the end of its callback on every call (J514)
  const capFinal = replay(capDelay);
  const engineFinal = replay(engineDelay);
  if (capFinal === undefined || engineFinal === undefined || !isSameDelay(engineFinal, finalDelay)) {
    return "UNKNOWN";
  }

  return isSameDelay(finalDelay, capFinal) ? "MAX" : capFinal;
}

/** Rock Bottom and the Sad Onion probe need MaxFireDelay after the evaluation, so these players are computed at POST_UPDATE. */
export function needsUpdateRead(player: EntityPlayer, usedD8: boolean): boolean {
  return player.GetCollectibleNum(CollectibleType.ROCK_BOTTOM) > 0 || !isFormulaKnown(readTearFacts(player, usedD8));
}

/** `replay` is given only inside the final FIRE_DELAY evaluation, where MaxFireDelay is the final delay. */
export function readPlayerTearCap(
  player: EntityPlayer,
  engineDelay: number,
  usedD8: boolean,
  replay?: FireDelayReplay,
): TearCap {
  if (ownsUltraPaschalCandle(player)) {
    return "UNKNOWN";
  }

  const facts = readTearFacts(player, usedD8);
  const hasRockBottom = facts.collectibleNum(CollectibleType.ROCK_BOTTOM) > 0;
  const cap = readTearCap(engineDelay, facts);
  // Rock Bottom keeps a faster delay than the items give (observed in game, J514); once that reaches the cap no tears-up raises it.
  const keptDelay = player.MaxFireDelay;
  if (hasRockBottom && typeof cap === "number" && (keptDelay < cap || isSameDelay(keptDelay, cap))) {
    return "MAX";
  }

  if (cap !== "UNKNOWN") {
    return replay === undefined
      ? cap
      : followMods(tearsToFireDelay(capTears(facts)), engineDelay, player.MaxFireDelay, replay);
  }

  // Removing an added item leaves a Rock Bottom player at the faster tears (observed in game, J514).
  if (hasRockBottom) {
    return "UNKNOWN";
  }

  return probeIsAtCap(player) ? "MAX" : "UNKNOWN";
}

export function createTearCapProvider(
  api: StatsPlusAPI.API,
  mod: Mod,
): StatsPlusAPI.Provider {
  const TEXT_MAX = "MAX";
  const RECOMPUTE_THROTTLE_MS = 3_000;
  // GetPtrHash of mounted players who used D8 this run: the computable gets only the player, the persisted list is by player index.
  const d8Users = new Set<PtrHash>();
  // every mounted player's readers; a replay re-runs all of them, so they skip while it runs
  const engineReaders = new Set<unknown>();
  const finalReaders = new Set<unknown>();
  let replaying = false;

  /** A callback before the engine reader or after the final reader made the replay differ (J514): ours must be first and last. */
  function isReplayOrderSafe(): boolean {
    let first: unknown;
    let last: unknown;
    // eslint-disable-next-line no-restricted-syntax
    for (const entry of Isaac.GetCallbacks(ModCallback.EVALUATE_CACHE, false)) {
      const param = entry.Param;
      if (param === undefined || param === -1 || param === CacheFlag.FIRE_DELAY) {
        // Mod Error Container wraps Function and keeps ours in Original
        const fn = (entry as { Original?: unknown }).Original ?? entry.Function;
        first ??= fn;
        last = fn;
      }
    }
    return engineReaders.has(first) && finalReaders.has(last);
  }

  function replayFor(player: EntityPlayer, finalDelay: number): FireDelayReplay {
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
        // without Mod Error Container another mod's error reaches here (J514)
        result = undefined;
      }
      player.MaxFireDelay = finalDelay;
      replaying = false;
      return result;
    };
  }

  return api.provider({
    id: TEAR_CAP_PROVIDER_ID,
    name: "Tear Cap",
    description: "Displays maximum tears value.",
    targets: [api.stat.tears],
    color: "GREEN",
    state: {
      maxFireDelay: {
        initial: () => 0 as TearCap,
      },
      seed: {
        initial: () => Game().GetSeeds().GetStartSeed(),
        persistent: true,
      },
      usedD8: {
        initial: () => [] as boolean[],
        persistent: true,
      },
    },
    display: {
      value: {
        get: (state) => state.maxFireDelay,
        format: (cap) => {
          if (cap === "MAX") {
            return TEXT_MAX;
          }

          if (cap === "UNKNOWN") {
            return undefined;
          }

          return `/${toFixedFormatted(fireDelayToTears(cap), 2)}`;
        },
      },
      change: {
        compute: (prev, next) => (
          (typeof prev === "number" && typeof next === "number" && prev !== next)
            ? (fireDelayToTears(next) - fireDelayToTears(prev))
            : undefined
        ),
        isPositive: (diff) => (typeof diff === "number" && diff > 0),
        format: (diff) => (
          (typeof diff === "number" && diff !== 0)
            ? `${diff > 0 ? "+" : ""}${toFixedFormatted(diff, 2)}`
            : undefined
        ),
      },
    },
    conditions: {
      isMax: {
        id: "is-max",
        name: "Tear cap is reached",
        description: "Activates when the max tear level is reached.",
      },
    },
    computables: {
      computeTearCap(player: EntityPlayer, engineDelay?: number, replay?: FireDelayReplay): TearCap {
        return readPlayerTearCap(player, engineDelay ?? player.MaxFireDelay, d8Users.has(GetPtrHash(player)), replay);
      },
    },
    mount(ctx) {
      // unobserved: Exit & Continue keeps the start seed, a new run changes it (createD8MultiplierProvider relies on it too).
      // shortcut: a new run on the same seed keeps the record, so it falls back to the probe; upgrade to POST_GAME_STARTED's isContinued if that shows.
      const startSeed = Game().GetSeeds().GetStartSeed();
      if (ctx.state.seed.current() !== startSeed) {
        ctx.state.usedD8.reset(true);
        ctx.state.seed.set(startSeed, true);
      }

      const hash = GetPtrHash(ctx.player);
      if (ctx.state.usedD8.current()[ctx.playerIndex] === true) {
        d8Users.add(hash);
      } else {
        d8Users.delete(hash);
      }

      // shortcut: until the first FIRE_DELAY evaluation the current MaxFireDelay stands in, off with Rock Bottom or a mod changing fire delay; force a FIRE_DELAY evaluation on mount if a wrong first reading shows.
      let engineDelay: number | undefined;

      function setCap(cap: TearCap, silent: boolean): void {
        ctx.state.maxFireDelay.set(cap, silent);
        ctx.conditions.isMax.setActive(cap === "MAX");
      }

      const recomputeCap = throttle(RECOMPUTE_THROTTLE_MS, (silent: boolean) => {
        setCap(ctx.computables.computeTearCap(ctx.player, engineDelay), silent);
      });

      let recompute = false;
      // the final delay the last evaluation left, undefined on the POST_UPDATE path (Rock Bottom keeps a different MaxFireDelay there)
      let finalDelay: number | undefined;
      let evaluated = false;
      function updateListener(): void {
        // another mod wrote MaxFireDelay outside any evaluation (seen in game, J514): its maths is unknown
        const writtenOutside = !evaluated && finalDelay !== undefined && !isSameDelay(ctx.player.MaxFireDelay, finalDelay);
        evaluated = false;
        if (writtenOutside) {
          finalDelay = undefined;
          setCap("UNKNOWN", false);
          return;
        }

        if (!recompute) {
          return;
        }

        recomputeCap(false);
        recompute = false;
      }

      // math.mininteger: the engine's own fire delay, before any mod and before Rock Bottom applies its kept best (observed in game, J514).
      function engineReader(entityPlayer: EntityPlayer, cacheFlag: CacheFlag): void {
        if (replaying || cacheFlag !== CacheFlag.FIRE_DELAY || entityPlayer.Index !== ctx.player.Index) {
          return;
        }

        engineDelay = entityPlayer.MaxFireDelay;
      }

      // math.maxinteger: the final fire delay after every mod; computed here at each evaluation so the value is never stale.
      // unobserved: every change the formula reads comes with a FIRE_DELAY evaluation (other cache flags no longer recompute).
      function finalReader(entityPlayer: EntityPlayer, cacheFlag: CacheFlag): void {
        if (replaying || cacheFlag !== CacheFlag.FIRE_DELAY || entityPlayer.Index !== ctx.player.Index) {
          return;
        }

        evaluated = true;
        if (needsUpdateRead(entityPlayer, d8Users.has(hash))) {
          finalDelay = undefined;
          recompute = true;
          return;
        }

        finalDelay = entityPlayer.MaxFireDelay;
        const replay = replayFor(entityPlayer, finalDelay);
        setCap(ctx.computables.computeTearCap(entityPlayer, engineDelay, replay), false);
      }

      function useItemListener(collectible: CollectibleType, _rng: RNG, entityPlayer: EntityPlayer): undefined {
        if (collectible !== CollectibleType.D8 || entityPlayer.Index !== ctx.player.Index) {
          return undefined;
        }

        d8Users.add(hash);
        ctx.state.usedD8.set(withPlayerEntry(ctx.state.usedD8.current(), ctx.playerIndex, true, () => false), true);
        recompute = true;
        return undefined;
      }

      engineReaders.add(engineReader);
      finalReaders.add(finalReader);
      mod.AddPriorityCallback(ModCallback.EVALUATE_CACHE, math.mininteger, engineReader);
      mod.AddPriorityCallback(ModCallback.EVALUATE_CACHE, math.maxinteger, finalReader);
      mod.AddCallback(ModCallback.POST_UPDATE, updateListener);
      mod.AddCallback(ModCallback.POST_USE_ITEM, useItemListener);
      recomputeCap(true);

      return () => {
        d8Users.delete(hash);
        engineReaders.delete(engineReader);
        finalReaders.delete(finalReader);
        mod.RemoveCallback(ModCallback.EVALUATE_CACHE, engineReader);
        mod.RemoveCallback(ModCallback.EVALUATE_CACHE, finalReader);
        mod.RemoveCallback(ModCallback.POST_UPDATE, updateListener);
        mod.RemoveCallback(ModCallback.POST_USE_ITEM, useItemListener);
      };
    },
  });
}
