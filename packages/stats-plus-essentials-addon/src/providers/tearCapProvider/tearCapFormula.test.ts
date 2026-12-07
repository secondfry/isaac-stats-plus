import type { Mock } from "vitest";
import {
  CollectibleType as C,
  NullItemID as N,
  PlayerType as P,
  PlayerVariant,
  TrinketType as T,
  WeaponType as W,
} from "isaac-typescript-definitions";
import {
  capTears,
  isFormulaKnown,
  readTearCap,
  tearsToFireDelay,
  type TearFacts,
} from "~/providers/tearCapProvider/tearCapFormula";
import { readPlayerTearCap } from "~/providers/tearCapProvider/createTearCapProvider";

interface Fake {
  playerType?: P;
  weapon?: W;
  items?: Partial<Record<C, number>>;
  effects?: Partial<Record<C, number>>;
  nulls?: Partial<Record<N, number>>;
  trinkets?: Partial<Record<T, number>>;
  noTrinketEffect?: boolean;
  isCoopBabyOrGhost?: boolean;
  inChallenge?: boolean;
  usedD8?: boolean;
}

function fake(f: Fake = {}): TearFacts {
  return {
    playerType: f.playerType ?? P.ISAAC,
    isCoopBabyOrGhost: f.isCoopBabyOrGhost ?? false,
    inChallenge: f.inChallenge ?? false,
    usedD8: f.usedD8 ?? false,
    collectibleNum: (id) => f.items?.[id] ?? 0,
    collectibleEffectNum: (id) => f.effects?.[id] ?? 0,
    nullEffectNum: (id) => f.nulls?.[id] ?? 0,
    trinketMultiplier: (id) => f.trinkets?.[id] ?? 0,
    hasTrinketEffect: (id) => f.noTrinketEffect !== true && (f.trinkets?.[id] ?? 0) > 0,
    hasWeapon: (w) => w === (f.weapon ?? W.TEARS),
  };
}

const capDelay = (f: Fake): number => tearsToFireDelay(capTears(fake(f)));

// Cap delays observed in game at 6 Sad Onions (ITF, Repentance+ J514).
const AT_CAP: [string, Fake, number][] = [
  ["plain Isaac", {}, 5.0],
  ["Judas", { playerType: P.JUDAS }, 5.0],
  ["Samson", { playerType: P.SAMSON }, 5.0],
  ["Lilith", { playerType: P.LILITH }, 5.0],
  ["Jacob", { playerType: P.JACOB }, 5.0],
  ["Esau", { playerType: P.ESAU }, 5.0],
  ["Tainted Keeper", { playerType: P.KEEPER_B }, 5.0],
  ["The Forgotten", { playerType: P.FORGOTTEN, weapon: W.BONE }, 11.0],
  ["Tainted Forgotten", { playerType: P.FORGOTTEN_B, weapon: W.BONE }, 11.0],
  ["Mom's Perfume + Soy Milk", { items: { [C.MOMS_PERFUME]: 1, [C.SOY_MILK]: 1 } }, -0.0083],
  ["Cancer + Inner Eye", { trinkets: { [T.CANCER]: 1 }, items: { [C.INNER_EYE]: 1 } }, 8.8039],
  ["Berserk! used + Eye Drops", { effects: { [C.BERSERK]: 1 }, items: { [C.EYE_DROPS]: 1 }, weapon: W.BONE }, 5.0],
  ["Tainted Eve + Eve's Mascara", { playerType: P.EVE_B, items: { [C.EVES_MASCARA]: 1 } }, 12.7741],
  ["It Hurts 2 hits", { nulls: { [N.IT_HURTS]: 2 } }, 3.5455],
  ["Luna x2", { nulls: { [N.LUNA]: 2 } }, 3.6154],
  ["Odd Mushroom Thin x2", { items: { [C.ODD_MUSHROOM_THIN]: 2 } }, 3.0541],
  ["Mom's Perfume x2", { items: { [C.MOMS_PERFUME]: 2 } }, 4.0],
  ["golden Cancer", { trinkets: { [T.CANCER]: 2 } }, 3.2857],
  // same delay as golden Cancer; unobserved: GetTrinketMultiplier reading 2 under Mom's Box
  ["Mom's Box + Cancer", { trinkets: { [T.CANCER]: 2 } }, 3.2857],
  ["golden Cracked Crown", { trinkets: { [T.CRACKED_CROWN]: 2 } }, 4.0769],
  ["Equality with unequal pickups", { trinkets: { [T.EQUALITY]: 1 }, noTrinketEffect: true }, 5.0],
  ["Paschal Candle 1", { effects: { [C.PASCHAL_CANDLE]: 1 } }, 4.5556],
  ["Azazel's Stump on Isaac", { trinkets: { [T.AZAZELS_STUMP]: 1 } }, 5.0],
  ["Azazel + Brimstone", { playerType: P.AZAZEL, items: { [C.BRIMSTONE]: 1 }, weapon: W.BRIMSTONE }, 17.0],
  ["Azazel + Haemolacria", { playerType: P.AZAZEL, items: { [C.HAEMOLACRIA]: 1 } }, 21.0],
  ["Polyphemus + Dr. Fetus", { items: { [C.POLYPHEMUS]: 1, [C.DR_FETUS]: 1 }, weapon: W.BOMBS }, 34.7143],
  ["Ipecac + Brimstone", { items: { [C.IPECAC]: 1, [C.BRIMSTONE]: 1 }, weapon: W.BRIMSTONE }, 17.0],
  ["Ipecac + Technology", { items: { [C.IPECAC]: 1, [C.TECHNOLOGY]: 1 }, weapon: W.LASER }, 17.0],
  // recorded weapon: Tears (weapons 1), not Dr. Fetus's bombs
  ["Haemolacria + Dr. Fetus", { items: { [C.HAEMOLACRIA]: 1, [C.DR_FETUS]: 1 } }, 31.0],
  ["Haemolacria + Monstro's Lung", {
    items: { [C.HAEMOLACRIA]: 1, [C.MONSTROS_LUNG]: 1 }, weapon: W.MONSTROS_LUNG,
  }, 67.8],
  ["Anti-Gravity + Brimstone", { items: { [C.ANTI_GRAVITY]: 1, [C.BRIMSTONE]: 1 }, weapon: W.BRIMSTONE }, 17.0],
  ["Tractor Beam effect only", { effects: { [C.TRACTOR_BEAM]: 1 } }, 4.0],
  ["Odd Mushroom Thin effect only", { effects: { [C.ODD_MUSHROOM_THIN]: 1 } }, 3.4776],
  ["Tainted Lazarus", { playerType: P.LAZARUS_B }, 5.0],
  ["Eye Drops", { items: { [C.EYE_DROPS]: 1 } }, 4.0],
  ["Cancer", { trinkets: { [T.CANCER]: 1 } }, 4.0],
  ["Mom's Perfume", { items: { [C.MOMS_PERFUME]: 1 } }, 4.4545],
  ["Odd Mushroom Thin", { items: { [C.ODD_MUSHROOM_THIN]: 1 } }, 3.4776],
  ["2Spooky", { items: { [C.TWO_SPOOKY]: 1 } }, 4.4545],
  ["Guillotine", { items: { [C.GUILLOTINE]: 1 } }, 4.4545],
  ["Cricket's Body", { items: { [C.CRICKETS_BODY]: 1 } }, 4.4545],
  ["Capricorn", { items: { [C.CAPRICORN]: 1 } }, 4.4545],
  ["Pisces", { items: { [C.PISCES]: 1 } }, 4.4545],
  ["Anti-Gravity", { items: { [C.ANTI_GRAVITY]: 1 } }, 4.0],
  ["Azazel", { playerType: P.AZAZEL, weapon: W.BRIMSTONE }, 21.5],
  ["Brimstone", { items: { [C.BRIMSTONE]: 1 }, weapon: W.BRIMSTONE }, 17.0],
  ["Dr. Fetus", { items: { [C.DR_FETUS]: 1 }, weapon: W.BOMBS }, 14.0],
  ["Monstro's Lung", { items: { [C.MONSTROS_LUNG]: 1 }, weapon: W.MONSTROS_LUNG }, 24.8],
  ["Tech X + Monstro's Lung", { items: { [C.MONSTROS_LUNG]: 1 }, weapon: W.TECH_X }, 17.6],
  ["Ipecac", { items: { [C.IPECAC]: 1 } }, 17.0],
  ["Technology 2", { items: { [C.TECHNOLOGY_2]: 1 } }, 8.0],
  ["Eve's Mascara", { items: { [C.EVES_MASCARA]: 1 } }, 8.0909],
  ["Tainted Eve", { playerType: P.EVE_B }, 8.0909],
  ["Mutant Spider", { items: { [C.MUTANT_SPIDER]: 1 } }, 13.2857],
  ["Polyphemus", { items: { [C.POLYPHEMUS]: 1 } }, 13.2857],
  ["Inner Eye", { items: { [C.INNER_EYE]: 1 } }, 10.7647],
  ["Inner Eye + 20/20", { items: { [C.INNER_EYE]: 1, [C.TWENTY_TWENTY]: 1 } }, 5.0],
  ["Almond Milk", { items: { [C.ALMOND_MILK]: 1 } }, 0.5],
  ["Almond + Soy Milk", { items: { [C.ALMOND_MILK]: 1, [C.SOY_MILK]: 1 } }, 0.5],
  ["Soy Milk", { items: { [C.SOY_MILK]: 1 } }, 0.0909],
  ["Haemolacria", { items: { [C.HAEMOLACRIA]: 1 } }, 21.0],
  ["Haemolacria + Brimstone", { items: { [C.HAEMOLACRIA]: 1, [C.BRIMSTONE]: 1 } }, 41.0],
  ["Berserk! used", { effects: { [C.BERSERK]: 1 }, weapon: W.BONE }, 5.6667],
  ["Dark Prince's Crown", { effects: { [C.DARK_PRINCES_CROWN]: 1 } }, 3.2857],
  ["Tractor Beam", { items: { [C.TRACTOR_BEAM]: 1 } }, 4.0],
  ["Reverse Empress", { nulls: { [N.REVERSE_EMPRESS]: 1 } }, 3.6154],
  ["Wavy Cap x1", { effects: { [C.WAVY_CAP]: 1 } }, 4.2174],
  ["Wavy Cap x2", { effects: { [C.WAVY_CAP]: 2 } }, 3.6154],
  ["It Hurts", { nulls: { [N.IT_HURTS]: 1 } }, 3.8387],
  ["Luna", { nulls: { [N.LUNA]: 1 } }, 4.0],
  ["Equality", { trinkets: { [T.EQUALITY]: 1 } }, 3.2857],
  ["Reverse Hanged Man", { nulls: { [N.REVERSE_HANGED_MAN]: 1 } }, 10.7647],
  ["Reverse Chariot", { nulls: { [N.REVERSE_CHARIOT]: 1 } }, 0.5],
  ["Cracked Crown", { trinkets: { [T.CRACKED_CROWN]: 1 } }, 4.5],
  ["Cracked Crown on Tainted Bethany", { playerType: P.BETHANY_B, trinkets: { [T.CRACKED_CROWN]: 1 } }, 5.2857],
  ["Tainted Bethany", { playerType: P.BETHANY_B }, 5.7692],
  ["Bloody Gust 1 hit", { items: { [C.BLOODY_GUST]: 1 }, effects: { [C.BLOODY_GUST]: 1 } }, 4.7143],
  ["Bloody Gust 3 hits", { items: { [C.BLOODY_GUST]: 1 }, effects: { [C.BLOODY_GUST]: 3 } }, 3.9587],
];

// Delays observed below the cap at 0 Sad Onions, with the cap delay observed for the same setup at 6.
const BELOW_CAP: [string, Fake, number, number][] = [
  ["plain", {}, 10.0, 5.0],
  ["Eye Drops", { items: { [C.EYE_DROPS]: 1 } }, 8.1667, 4.0],
  ["Brimstone", { items: { [C.BRIMSTONE]: 1 }, weapon: W.BRIMSTONE }, 32.0, 17.0],
  ["Haemolacria", { items: { [C.HAEMOLACRIA]: 1 } }, 31.0, 21.0],
  ["Berserk!", { effects: { [C.BERSERK]: 1 }, weapon: W.BONE }, 7.9189, 5.6667],
  ["Almond Milk", { items: { [C.ALMOND_MILK]: 1 } }, 1.75, 0.5],
  ["Mom's Perfume + Soy Milk", { items: { [C.MOMS_PERFUME]: 1, [C.SOY_MILK]: 1 } }, 0.6901, -0.0083],
  ["Cancer + Inner Eye", { trinkets: { [T.CANCER]: 1 }, items: { [C.INNER_EYE]: 1 } }, 14.7819, 8.8039],
  ["Berserk! used + Eye Drops", {
    effects: { [C.BERSERK]: 1 }, items: { [C.EYE_DROPS]: 1 }, weapon: W.BONE,
  }, 7.25, 5.0],
  ["Tainted Eve + Eve's Mascara", { playerType: P.EVE_B, items: { [C.EVES_MASCARA]: 1 } }, 36.7648, 12.7741],
  ["Azazel + Brimstone", { playerType: P.AZAZEL, items: { [C.BRIMSTONE]: 1 }, weapon: W.BRIMSTONE }, 26.8786, 17.0],
  ["Azazel + Haemolacria", { playerType: P.AZAZEL, items: { [C.HAEMOLACRIA]: 1 } }, 27.5857, 21.0],
  ["Polyphemus + Dr. Fetus", { items: { [C.POLYPHEMUS]: 1, [C.DR_FETUS]: 1 }, weapon: W.BOMBS }, 64.4762, 34.7143],
  // recorded weapon: Tears (weapons 1), not Dr. Fetus's bombs
  ["Haemolacria + Dr. Fetus", { items: { [C.HAEMOLACRIA]: 1, [C.DR_FETUS]: 1 } }, 41.0, 31.0],
  ["Haemolacria + Monstro's Lung", {
    items: { [C.HAEMOLACRIA]: 1, [C.MONSTROS_LUNG]: 1 }, weapon: W.MONSTROS_LUNG,
  }, 89.3, 67.8],
  ["The Forgotten", { playerType: P.FORGOTTEN, weapon: W.BONE }, 21.0, 11.0],
  ["Tainted Forgotten", { playerType: P.FORGOTTEN_B, weapon: W.BONE }, 21.0, 11.0],
];

describe("tear cap formula", () => {
  it.each(AT_CAP)("%s caps at the observed delay", (_name, f, observed) => {
    expect(Math.abs(capDelay(f) - observed)).toBeLessThan(1e-3);
    expect(readTearCap(observed, fake(f))).toBe("MAX");
  });

  it.each(BELOW_CAP)("%s reads below the cap", (_name, f, observed, observedCap) => {
    const cap = readTearCap(observed, fake(f));
    expect(typeof cap).toBe("number");
    expect(Math.abs((cap as number) - observedCap)).toBeLessThan(1e-3);
  });

  it("a delay faster than the computed cap is unknown", () => {
    expect(readTearCap(capDelay({}) - 1, fake({}))).toBe("UNKNOWN");
  });
});

describe("unmodelled triggers", () => {
  it.each<[string, Fake]>([
    ["D8 held", { items: { [C.D8]: 1 } }],
    ["D8 used then removed", { effects: { [C.D8]: 1 } }],
    ["D8 used, then the item and its effect gone", { usedD8: true }],
    ["Brittle Bones held", { items: { [C.BRITTLE_BONES]: 1 } }],
    ["Zodiac held", { items: { [C.ZODIAC]: 1 } }],
    ["Kidney Stone held", { items: { [C.KIDNEY_STONE]: 1 } }],
    ["Blood Rights effect", { effects: { [C.BLOOD_RIGHTS]: 1 } }],
    ["Decap Attack effect", { effects: { [C.DECAP_ATTACK]: 1 } }],
    ["co-op baby or ghost", { isCoopBabyOrGhost: true }],
    ["challenge", { inChallenge: true }],
  ])("%s makes the formula unknown", (_name, f) => {
    expect(isFormulaKnown(fake(f))).toBe(false);
    expect(readTearCap(5, fake(f))).toBe("UNKNOWN");
  });

  it("Eye Drops and Brimstone keep the formula known", () => {
    expect(isFormulaKnown(fake({ items: { [C.EYE_DROPS]: 1, [C.BRIMSTONE]: 1 } }))).toBe(true);
  });
});

describe("readPlayerTearCap fallback", () => {
  beforeEach(() => {
    vi.stubGlobal("Isaac", { GetChallenge: () => 0 });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  type FakePlayer = EntityPlayer & { AddCollectible: Mock, RemoveCollectible: Mock };

  function fakePlayer(items: Partial<Record<C, number>>): FakePlayer {
    return {
      MaxFireDelay: 5,
      Variant: PlayerVariant.PLAYER,
      IsCoopGhost: () => false,
      GetPlayerType: () => P.ISAAC,
      GetCollectibleNum: (id: C) => items[id] ?? 0,
      GetTrinketMultiplier: () => 0,
      HasWeaponType: (w: W) => w === W.TEARS,
      GetEffects: () => ({
        GetCollectibleEffectNum: () => 0,
        GetNullEffectNum: () => 0,
        HasTrinketEffect: () => false,
      }),
      AddCollectible: vi.fn(),
      RemoveCollectible: vi.fn(),
    } as unknown as FakePlayer;
  }

  it("Rock Bottom with D8 shows no cap and adds nothing", () => {
    const player = fakePlayer({ [C.ROCK_BOTTOM]: 1, [C.D8]: 1 });
    expect(readPlayerTearCap(player, 5, false)).toBe("UNKNOWN");
    expect(player.AddCollectible).not.toHaveBeenCalled();
  });

  it("Rock Bottom whose kept delay reached the cap shows MAX", () => {
    const player = fakePlayer({ [C.ROCK_BOTTOM]: 1 });
    expect(readPlayerTearCap(player, 10, false)).toBe("MAX");
    expect(player.AddCollectible).not.toHaveBeenCalled();
  });

  it("D8 without Rock Bottom probes one Sad Onion", () => {
    const player = fakePlayer({ [C.D8]: 1 });
    expect(readPlayerTearCap(player, 5, false)).toBe("MAX");
    expect(player.AddCollectible).toHaveBeenCalledOnce();
    expect(player.AddCollectible).toHaveBeenCalledWith(C.SAD_ONION, 0, false);
    expect(player.RemoveCollectible).toHaveBeenCalledOnce();
    expect(player.RemoveCollectible).toHaveBeenCalledWith(C.SAD_ONION);
  });
});
