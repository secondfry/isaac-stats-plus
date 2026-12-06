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
import {
  fireDelayToTears,
  isSameDelay,
  readTearCap,
  type TearCap,
  type TearFacts,
} from "~/providers/tearCapProvider/tearCapFormula";

function readTearFacts(player: EntityPlayer): TearFacts {
  const effects = player.GetEffects();
  return {
    playerType: player.GetPlayerType(),
    isCoopBaby: player.Variant !== PlayerVariant.PLAYER || player.IsCoopGhost(),
    inChallenge: Isaac.GetChallenge() !== Challenge.NULL,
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

export function computeTearCap(player: EntityPlayer, engineDelay: number): TearCap {
  const facts = readTearFacts(player);
  const cap = readTearCap(engineDelay, facts);
  if (cap !== "UNKNOWN") {
    return cap;
  }

  // Adding and removing an item permanently boosts a Rock Bottom player (observed in game, J514).
  if (facts.collectibleNum(CollectibleType.ROCK_BOTTOM) > 0) {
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
    mount(ctx) {
      // shortcut: until the first FIRE_DELAY evaluation, the current MaxFireDelay stands in; it is off with Rock Bottom or mods that change fire delay. Force a FIRE_DELAY evaluation on mount if a wrong first reading shows up.
      let engineDelay: number | undefined;

      const recomputeCap = throttle(RECOMPUTE_THROTTLE_MS, (silent: boolean) => {
        const cap = computeTearCap(ctx.player, engineDelay ?? ctx.player.MaxFireDelay);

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

      // IMPORTANT runs before default-priority mods; Rock Bottom applies after every Lua callback (observed in game, J514). The probe stays out of here.
      function listener(entityPlayer: EntityPlayer, cacheFlag: CacheFlag): void {
        if (entityPlayer.Index !== ctx.player.Index) {
          return;
        }

        if (cacheFlag === CacheFlag.FIRE_DELAY) {
          engineDelay = entityPlayer.MaxFireDelay;
        }
        recompute = true;
      }

      mod.AddPriorityCallback(ModCallback.EVALUATE_CACHE, CallbackPriority.IMPORTANT, listener);
      mod.AddCallback(ModCallback.POST_UPDATE, updateListener);
      recomputeCap(true);

      return () => {
        mod.RemoveCallback(ModCallback.EVALUATE_CACHE, listener);
        mod.RemoveCallback(ModCallback.POST_UPDATE, updateListener);
      };
    },
  });
}
