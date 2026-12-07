import type * as StatsPlusAPI from "@isaac-stats-plus/api";
import {
  CacheFlag,
  CallbackPriority,
  Challenge,
  CollectibleType,
  ModCallback,
  PlayerVariant,
} from "isaac-typescript-definitions";
import { toFixedFormatted } from "@isaac-stats-plus/common";
import { TEAR_CAP_PROVIDER_ID } from "~/essentialsAddonConstants";
import { throttle } from "~/throttle";
import { withPlayerEntry } from "~/common/withPlayerEntry";
import {
  fireDelayToTears,
  isSameDelay,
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

export function readPlayerTearCap(player: EntityPlayer, engineDelay: number, usedD8: boolean): TearCap {
  const facts = readTearFacts(player, usedD8);
  const hasRockBottom = facts.collectibleNum(CollectibleType.ROCK_BOTTOM) > 0;
  const cap = readTearCap(engineDelay, facts);
  // Rock Bottom keeps a faster delay than the items give (observed in game, J514); once that reaches the cap no tears-up raises it.
  const keptDelay = player.MaxFireDelay;
  if (hasRockBottom && typeof cap === "number" && (keptDelay < cap || isSameDelay(keptDelay, cap))) {
    return "MAX";
  }

  if (cap !== "UNKNOWN") {
    return cap;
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
      computeTearCap(player: EntityPlayer, engineDelay?: number): TearCap {
        return readPlayerTearCap(player, engineDelay ?? player.MaxFireDelay, d8Users.has(GetPtrHash(player)));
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

      const recomputeCap = throttle(RECOMPUTE_THROTTLE_MS, (silent: boolean) => {
        const cap = ctx.computables.computeTearCap(ctx.player, engineDelay);

        ctx.state.maxFireDelay.set(cap, silent);
        ctx.conditions.isMax.setActive(cap === "MAX");
      });

      let recompute = false;
      function updateListener(): void {
        if (!recompute) {
          return;
        }

        recomputeCap(false);
        recompute = false;
      }

      // IMPORTANT: the engine's own fire delay, before Rock Bottom applies its kept best (observed in game, J514); the probe stays out of here.
      // shortcut: other mods' tears changes are missed at IMPORTANT (Sewing Machine's Holy Fart read 5.0 here, 1.25 real, J514), so the cap ignores them; the next PR follows them.
      function listener(entityPlayer: EntityPlayer, cacheFlag: CacheFlag): void {
        if (entityPlayer.Index !== ctx.player.Index) {
          return;
        }

        if (cacheFlag === CacheFlag.FIRE_DELAY) {
          engineDelay = entityPlayer.MaxFireDelay;
        }
        recompute = true;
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

      mod.AddPriorityCallback(ModCallback.EVALUATE_CACHE, CallbackPriority.IMPORTANT, listener);
      mod.AddCallback(ModCallback.POST_UPDATE, updateListener);
      mod.AddCallback(ModCallback.POST_USE_ITEM, useItemListener);
      recomputeCap(true);

      return () => {
        d8Users.delete(hash);
        mod.RemoveCallback(ModCallback.EVALUATE_CACHE, listener);
        mod.RemoveCallback(ModCallback.POST_UPDATE, updateListener);
        mod.RemoveCallback(ModCallback.POST_USE_ITEM, useItemListener);
      };
    },
  });
}
