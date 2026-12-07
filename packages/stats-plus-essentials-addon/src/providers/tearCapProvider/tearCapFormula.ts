import {
  CollectibleType,
  NullItemID,
  PlayerType,
  TrinketType,
  WeaponType,
} from "isaac-typescript-definitions";

// Each step is fitted to MaxFireDelay values observed at the cap in game (Repentance+ J514); the tests hold every observed setup.
// unobserved: step order no tested pair spans (Cracked Crown after Eye Drops, Berserk! or Bloody Gust after a milk or Reverse Chariot, Haemolacria after Ipecac).
// unobserved: weapon Fetus (Polyphemus, Haemolacria), Ipecac with Monstro's Lung, Azazel's Stump's /1.25, counts above 1 for Tractor Beam, Anti-Gravity, Reverse Empress and Paschal Candle, Bloody Gust past 3 hits.
// unobserved: Equality needs HasTrinketEffect (unequal pickups gave no term, equal ones +2), the Inner Eye collectible effect counts like the item (only Reverse Hanged Man's null was seen), Tractor Beam or Odd Mushroom Thin held and active at once (each alone was seen).

/** What the formula needs to know about a player; the adapter reads it from the game, tests fake it. */
export interface TearFacts {
  playerType: PlayerType;
  isCoopBabyOrGhost: boolean;
  inChallenge: boolean;
  /** Used D8 this run: its multiplier outlived both D8 and its effect (ITF session tearcap-followup, J514). */
  usedD8: boolean;
  collectibleNum(id: CollectibleType): number;
  collectibleEffectNum(id: CollectibleType): number;
  nullEffectNum(id: NullItemID): number;
  trinketMultiplier(id: TrinketType): number;
  hasTrinketEffect(id: TrinketType): boolean;
  hasWeapon(weapon: WeaponType): boolean;
}

/** "MAX" at the cap, the cap's fire delay below it, "UNKNOWN" when it cannot be told. */
export type TearCap =
  | number
  | "MAX"
  | "UNKNOWN";

const PRE_CAP_DELAY = 5;
const EPSILON = 0.001;
const CROWN_FLOOR = 30 / 11;

type TriggerKind = "HELD" | "EFFECT";

/**
 * Items whose fire-rate term the formula cannot read. Seen in game (J514): D8's rolled multiplier, Blood Rights' hit count, Brittle Bones (+0.4 tears after one broken bone heart; more unobserved).
 * unobserved: a term for Experimental Treatment, Purity, TMTRAINER, Milk!, Camo Undies and a tears-giving Zodiac roll (tested, no change seen) and for Void, Epiphora, Kidney Stone, Hallowed Ground, Star of Bethlehem, Black Powder and Decap Attack (never tested).
 */
const UNMODELLED_TRIGGERS: readonly (readonly [TriggerKind, CollectibleType])[] = [
  ["EFFECT", CollectibleType.BLOOD_RIGHTS],
  // D8's multiplier outlasts the item and its effect, also both gone at once (ITF session tearcap-followup, J514), so TearFacts.usedD8 records a use; these two cover a D8 used before Stats+ loaded.
  // shortcut: usedD8 is set only by MC_USE_ITEM with D8 and only while the tear cap provider is mounted (no mod-level listener), upgrade if a D8 roll through another item shows a wrong cap; unobserved: whether any item rolls D8's multiplier without that callback.
  ["HELD", CollectibleType.D8],
  ["EFFECT", CollectibleType.D8],
  ["HELD", CollectibleType.EXPERIMENTAL_TREATMENT],
  ["HELD", CollectibleType.VOID],
  ["HELD", CollectibleType.BRITTLE_BONES],
  ["HELD", CollectibleType.PURITY],
  ["HELD", CollectibleType.EPIPHORA],
  ["HELD", CollectibleType.KIDNEY_STONE],
  // shortcut: glitched items are caught only through a held TMTRAINER, upgrade if one shows up without it.
  ["HELD", CollectibleType.TMTRAINER],
  ["EFFECT", CollectibleType.DECAP_ATTACK],
  ["HELD", CollectibleType.HALLOWED_GROUND],
  ["HELD", CollectibleType.STAR_OF_BETHLEHEM],
  ["HELD", CollectibleType.BLACK_POWDER],
  ["HELD", CollectibleType.MILK],
  ["HELD", CollectibleType.CAMO_UNDIES],
  ["HELD", CollectibleType.ZODIAC],
];

export function fireDelayToTears(fireDelay: number): number {
  return 30 / (fireDelay + 1);
}

export function tearsToFireDelay(tears: number): number {
  return 30 / tears - 1;
}

export function isSameDelay(a: number, b: number): boolean {
  return Math.abs(a - b) < EPSILON;
}

export function isFormulaKnown(facts: TearFacts): boolean {
  if (facts.isCoopBabyOrGhost || facts.inChallenge || facts.usedD8) {
    return false;
  }

  // a plain loop: Array.some would pull __TS__ArraySome from the shared, name-cached lualib_bundle
  // eslint-disable-next-line no-restricted-syntax
  for (const [kind, id] of UNMODELLED_TRIGGERS) {
    const count = kind === "HELD" ? facts.collectibleNum(id) : facts.collectibleEffectNum(id);
    if (count > 0) {
      return false;
    }
  }

  return true;
}

/** The first count gives base + per and each further one per: the fit to the caps observed at counts 1 and 2 (It Hurts, Luna, Odd Mushroom). */
function stacked(n: number, per: number, base: number): number {
  return n > 0 ? (n * per) + base : 0;
}

function flatTears(facts: TearFacts): number {
  const num = (id: CollectibleType): number => facts.collectibleNum(id);
  const effects = (id: CollectibleType): number => facts.collectibleEffectNum(id);
  const halves = num(CollectibleType.MOMS_PERFUME) + num(CollectibleType.CRICKETS_BODY)
    + num(CollectibleType.GUILLOTINE) + num(CollectibleType.CAPRICORN)
    + num(CollectibleType.PISCES) + num(CollectibleType.TWO_SPOOKY);

  return (0.5 * halves)
    + facts.trinketMultiplier(TrinketType.CANCER)
    + (effects(CollectibleType.DARK_PRINCES_CROWN) > 0 ? 2 : 0)
    + num(CollectibleType.TRACTOR_BEAM) + effects(CollectibleType.TRACTOR_BEAM)
    + (1.5 * facts.nullEffectNum(NullItemID.REVERSE_EMPRESS))
    + (0.75 * effects(CollectibleType.WAVY_CAP))
    + stacked(num(CollectibleType.ODD_MUSHROOM_THIN) + effects(CollectibleType.ODD_MUSHROOM_THIN), 0.7, 1)
    + (facts.hasTrinketEffect(TrinketType.EQUALITY) ? 2 * facts.trinketMultiplier(TrinketType.EQUALITY) : 0)
    + (facts.hasWeapon(WeaponType.BRIMSTONE) ? 0 : num(CollectibleType.ANTI_GRAVITY))
    + stacked(facts.nullEffectNum(NullItemID.IT_HURTS), 0.4, 0.8)
    + (0.4 * effects(CollectibleType.PASCHAL_CANDLE))
    + stacked(facts.nullEffectNum(NullItemID.LUNA), 0.5, 0.5);
}

/** Haemolacria lengthens the shot interval by `frames`. */
function addFrames(tears: number, frames: number): number {
  return 30 / ((30 / tears) + frames);
}

/** Tears at the cap: the engine clamps pre-cap delay to 5 and then applies these steps in this order (unobserved orders: see the file header). */
export function capTears(facts: TearFacts): number {
  const has = (id: CollectibleType): boolean => facts.collectibleNum(id) > 0;
  const weapon = (w: WeaponType): boolean => facts.hasWeapon(w);
  let t = fireDelayToTears(PRE_CAP_DELAY);

  if (has(CollectibleType.EYE_DROPS)) {
    t *= 1.2;
  }

  const crown = (1 + (0.2 * facts.trinketMultiplier(TrinketType.CRACKED_CROWN)))
    * (facts.playerType === PlayerType.BETHANY_B ? 0.75 : 1);
  t += (t - CROWN_FLOOR) * (crown - 1);

  t += flatTears(facts);

  if (!has(CollectibleType.TWENTY_TWENTY)) {
    if (has(CollectibleType.MUTANT_SPIDER) || (has(CollectibleType.POLYPHEMUS) && !weapon(WeaponType.FETUS))) {
      t *= 0.42;
    } else if (has(CollectibleType.INNER_EYE) || facts.collectibleEffectNum(CollectibleType.INNER_EYE) > 0
      || facts.nullEffectNum(NullItemID.REVERSE_HANGED_MAN) > 0) {
      t *= 0.51;
    }
  }

  const ipecac = has(CollectibleType.IPECAC);
  if (ipecac && (weapon(WeaponType.TEARS) || weapon(WeaponType.MONSTROS_LUNG) || weapon(WeaponType.LASER))) {
    t /= 3;
  }

  if (has(CollectibleType.HAEMOLACRIA)) {
    if (!ipecac && weapon(WeaponType.TEARS)) {
      t *= 0.5;
    }
    t = addFrames(t, weapon(WeaponType.FETUS) ? 4 : 10);
    let frames = 0;
    if (has(CollectibleType.BRIMSTONE)) {
      frames = 20;
    } else if (has(CollectibleType.DR_FETUS)) {
      frames = 10;
    }
    t = addFrames(t, weapon(WeaponType.MONSTROS_LUNG) ? frames * 0.5 : frames);
  }

  if (weapon(WeaponType.BRIMSTONE)) {
    t /= 3;
    const azazel = facts.playerType === PlayerType.AZAZEL || facts.hasTrinketEffect(TrinketType.AZAZELS_STUMP);
    if (azazel && !has(CollectibleType.BRIMSTONE)) {
      t /= 1.25;
    }
  } else if (weapon(WeaponType.BOMBS)) {
    t /= 2.5;
  } else if (weapon(WeaponType.BONE)) {
    t *= 0.5;
  }

  if (has(CollectibleType.TECHNOLOGY_2)) {
    t /= 1.5;
  }
  if (facts.playerType === PlayerType.EVE_B) {
    t *= 0.66;
  }
  if (has(CollectibleType.EVES_MASCARA)) {
    t *= 0.66;
  }

  if (weapon(WeaponType.MONSTROS_LUNG)) {
    t /= 4.3;
  } else if (weapon(WeaponType.TECH_X) && has(CollectibleType.MONSTROS_LUNG)) {
    t /= 3.1;
  }

  if (has(CollectibleType.ALMOND_MILK)) {
    t *= 4;
  } else if (has(CollectibleType.SOY_MILK)) {
    t *= 5.5;
  }

  if (facts.nullEffectNum(NullItemID.REVERSE_CHARIOT) > 0) {
    t *= 4;
  }

  if (facts.collectibleEffectNum(CollectibleType.BERSERK) > 0) {
    t += 2;
  }

  const gust = facts.collectibleEffectNum(CollectibleType.BLOODY_GUST);
  t += (0.05 * gust * gust) + (0.2 * gust);

  return t;
}

/** `engineDelay`: MaxFireDelay read first (math.mininteger) in EVALUATE_CACHE for FIRE_DELAY. */
export function readTearCap(engineDelay: number, facts: TearFacts): TearCap {
  if (!isFormulaKnown(facts)) {
    return "UNKNOWN";
  }

  const capDelay = tearsToFireDelay(capTears(facts));
  if (isSameDelay(engineDelay, capDelay)) {
    return "MAX";
  }

  // faster than the computed cap: a term the formula misses
  return engineDelay > capDelay ? capDelay : "UNKNOWN";
}
