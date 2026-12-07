import type * as StatsPlusAPI from "@isaac-stats-plus/api";
import { CollectibleType, ModCallback } from "isaac-typescript-definitions";
import { toFixedFormatted } from "@isaac-stats-plus/common";
import { TEAR_CAP_PROVIDER_ID } from "~/essentialsAddonConstants";
import { throttle } from "~/throttle";
import { withPlayerEntry } from "~/common/withPlayerEntry";
import { fireDelayToTears, isSameDelay, type TearCap } from "~/providers/tearCapProvider/tearCapFormula";
import { needsUpdateRead, readPlayerTearCap } from "~/providers/tearCapProvider/readPlayerTearCap";
import { createFireDelayReplayer, type FireDelayReplay } from "~/providers/tearCapProvider/fireDelayReplay";

export function createTearCapProvider(
  api: StatsPlusAPI.API,
  mod: Mod,
): StatsPlusAPI.Provider {
  const TEXT_MAX = "MAX";
  const RECOMPUTE_THROTTLE_MS = 3_000;
  // GetPtrHash of mounted players who used D8 this run: the computable gets only the player, the persisted list is by player index.
  const d8Users = new Set<PtrHash>();
  const replayer = createFireDelayReplayer();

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
      // the MaxFireDelay the last evaluation left on the replay path, undefined on the POST_UPDATE path
      let finalDelay: number | undefined;
      function updateListener(): void {
        // another mod wrote MaxFireDelay outside any evaluation: its maths is unknown
        // the engine changed MaxFireDelay only inside evaluations for an idle or shooting player and every tears item an ITF session tried
        // unobserved: tears changes that need damage dealt, kills or charging (Bloody Lust, Adrenaline, Brimstone and the like)
        if (finalDelay !== undefined && !isSameDelay(ctx.player.MaxFireDelay, finalDelay)) {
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

      // math.mininteger: the engine's own fire delay, before any mod and before Rock Bottom applies its kept best.
      function engineReader(entityPlayer: EntityPlayer): void {
        if (entityPlayer.Index !== ctx.player.Index) {
          return;
        }

        engineDelay = entityPlayer.MaxFireDelay;
      }

      // math.maxinteger: the final fire delay after every mod; computed here at each evaluation so the value is never stale.
      // the tears items an ITF session tried changed the fire delay only inside a FIRE_DELAY evaluation
      // unobserved: every other change the formula reads comes with one (other cache flags no longer recompute)
      function finalReader(entityPlayer: EntityPlayer): void {
        if (entityPlayer.Index !== ctx.player.Index) {
          return;
        }

        if (needsUpdateRead(entityPlayer, d8Users.has(hash))) {
          finalDelay = undefined;
          recompute = true;
          return;
        }

        // this evaluation's result supersedes a deferred one from an earlier evaluation
        recompute = false;
        finalDelay = entityPlayer.MaxFireDelay;
        // shortcut: middleware replacing computeTearCap still lets the replay run (ProviderInstance resolves the built-in first); unsafe mods get a file in otherMods/ instead, until the resolver passes a lazy initial value.
        const replay = replayer.replayFor(entityPlayer, finalDelay);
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

      const unregisterReaders = replayer.register(mod, engineReader, finalReader);
      mod.AddCallback(ModCallback.POST_UPDATE, updateListener);
      mod.AddCallback(ModCallback.POST_USE_ITEM, useItemListener);
      recomputeCap(true);

      return () => {
        d8Users.delete(hash);
        unregisterReaders();
        mod.RemoveCallback(ModCallback.POST_UPDATE, updateListener);
        mod.RemoveCallback(ModCallback.POST_USE_ITEM, useItemListener);
      };
    },
  });
}
