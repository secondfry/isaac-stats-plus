import type { Mock } from "vitest";
import {
  CollectibleType as C,
  PlayerType as P,
  PlayerVariant,
  WeaponType as W,
} from "isaac-typescript-definitions";
import { readPlayerTearCap } from "~/providers/tearCapProvider/readPlayerTearCap";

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

  it("an engine delay faster than the formula cap inside an evaluation adds nothing", () => {
    const player = fakePlayer({});
    expect(readPlayerTearCap(player, 4, false, (delay) => delay)).toBe("UNKNOWN");
    expect(player.AddCollectible).not.toHaveBeenCalled();
  });
});
