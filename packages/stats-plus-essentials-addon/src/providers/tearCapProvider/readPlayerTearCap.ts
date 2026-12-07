import type { FireDelayReplay } from "~/providers/tearCapProvider/fireDelayReplay";
import { Challenge, CollectibleType, PlayerVariant } from "isaac-typescript-definitions";
import { ultraPaschalCandleWritesFireDelay } from "~/otherMods/sewingMachine";
import {
  capTears,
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

/** Follows other mods: the cap is what their code makes of the cap delay, checked by replaying the engine delay back to the final one. */
function followMods(capDelay: number, engineDelay: number, finalDelay: number, replay: FireDelayReplay): TearCap {
  // cap first, engine delay last: a mod may store state from the delay on every call (Samael's samaelScytheMaxCharge, samael.lua:5551), so the last replay must be the engine's own
  const capFinal = replay(capDelay);
  const engineFinal = replay(engineDelay);
  if (capFinal === undefined || engineFinal === undefined || !isSameDelay(engineFinal, finalDelay)) {
    return "UNKNOWN";
  }

  if (isSameDelay(finalDelay, capFinal)) {
    return "MAX";
  }
  return finalDelay > capFinal ? capFinal : "UNKNOWN";
}

/**
 * Rock Bottom and the Sad Onion probe need MaxFireDelay after the evaluation, so these players are computed at POST_UPDATE.
 */
// shortcut: Rock Bottom players get the formula cap, other mods' tears changes ignored; replay for them once a session shows where Rock Bottom's kept delay sits relative to the final reader.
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
  if (ultraPaschalCandleWritesFireDelay(player)) {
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
  // Inside an evaluation (replay given) the probe's AddCollectible would start a nested evaluation.
  if (hasRockBottom || replay !== undefined) {
    return "UNKNOWN";
  }

  return probeIsAtCap(player) ? "MAX" : "UNKNOWN";
}
