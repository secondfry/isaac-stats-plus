import type { Mock } from "vitest";
import {
  CollectibleType as C,
  NullItemID as N,
  PlayerType as P,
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
import { computeTearCap } from "~/providers/tearCapProvider/createTearCapProvider";

interface Fake {
  playerType?: P;
  weapon?: W;
  items?: Partial<Record<C, number>>;
  effects?: Partial<Record<C, number>>;
  nulls?: Partial<Record<N, number>>;
  trinkets?: Partial<Record<T, number>>;
  isCoopBaby?: boolean;
  inChallenge?: boolean;
}

function fake(f: Fake = {}): TearFacts {
  return {
    playerType: f.playerType ?? P.ISAAC,
    isCoopBaby: f.isCoopBaby ?? false,
    inChallenge: f.inChallenge ?? false,
    collectibleNum: (id) => f.items?.[id] ?? 0,
    collectibleEffectNum: (id) => f.effects?.[id] ?? 0,
    nullEffectNum: (id) => f.nulls?.[id] ?? 0,
    trinketMultiplier: (id) => f.trinkets?.[id] ?? 0,
    hasTrinketEffect: (id) => (f.trinkets?.[id] ?? 0) > 0,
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
  // weapon assumed
  ["Tainted Forgotten", { playerType: P.FORGOTTEN_B, weapon: W.BONE }, 11.0],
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

// Isaac with 0 Sad Onions observed below the cap, and the cap delay observed for the same setup.
const BELOW_CAP: [string, Fake, number, number][] = [
  ["plain", {}, 10.0, 5.0],
  ["Eye Drops", { items: { [C.EYE_DROPS]: 1 } }, 8.1667, 4.0],
  ["Brimstone", { items: { [C.BRIMSTONE]: 1 }, weapon: W.BRIMSTONE }, 32.0, 17.0],
  ["Haemolacria", { items: { [C.HAEMOLACRIA]: 1 } }, 31.0, 21.0],
  ["Berserk!", { effects: { [C.BERSERK]: 1 }, weapon: W.BONE }, 7.9189, 5.6667],
  ["Almond Milk", { items: { [C.ALMOND_MILK]: 1 } }, 1.75, 0.5],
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
    ["Zodiac held", { items: { [C.ZODIAC]: 1 } }],
    ["Kidney Stone held", { items: { [C.KIDNEY_STONE]: 1 } }],
    ["Blood Rights effect", { effects: { [C.BLOOD_RIGHTS]: 1 } }],
    ["Decap Attack effect", { effects: { [C.DECAP_ATTACK]: 1 } }],
    ["co-op baby", { isCoopBaby: true }],
    ["challenge", { inChallenge: true }],
  ])("%s makes the formula unknown", (_name, f) => {
    expect(isFormulaKnown(fake(f))).toBe(false);
    expect(readTearCap(5, fake(f))).toBe("UNKNOWN");
  });

  it("Eye Drops and Brimstone keep the formula known", () => {
    expect(isFormulaKnown(fake({ items: { [C.EYE_DROPS]: 1, [C.BRIMSTONE]: 1 } }))).toBe(true);
  });
});

describe("computeTearCap fallback", () => {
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
      Variant: 0,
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
    expect(computeTearCap(player, 5)).toBe("UNKNOWN");
    expect(player.AddCollectible).not.toHaveBeenCalled();
  });

  it("D8 without Rock Bottom probes one Sad Onion", () => {
    const player = fakePlayer({ [C.D8]: 1 });
    expect(computeTearCap(player, 5)).toBe("MAX");
    expect(player.AddCollectible).toHaveBeenCalledOnce();
    expect(player.AddCollectible).toHaveBeenCalledWith(C.SAD_ONION, 0, false);
    expect(player.RemoveCollectible).toHaveBeenCalledOnce();
    expect(player.RemoveCollectible).toHaveBeenCalledWith(C.SAD_ONION);
  });
});
