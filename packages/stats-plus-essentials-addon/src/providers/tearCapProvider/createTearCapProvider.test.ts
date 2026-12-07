import type * as StatsPlusAPI from "@isaac-stats-plus/api";
import type { Mock } from "vitest";
import {
  CollectibleType as C,
  ModCallback,
  PlayerType as P,
  PlayerVariant,
  WeaponType as W,
} from "isaac-typescript-definitions";
import { createTearCapProvider } from "~/providers/tearCapProvider/createTearCapProvider";

type FakePlayer = EntityPlayer & { AddCollectible: Mock };
type UseItem = (collectible: C, rng: unknown, player: EntityPlayer) => undefined;

let nextIndex = 0;
function fakePlayer(): FakePlayer {
  nextIndex += 1;
  return {
    Index: nextIndex,
    MaxFireDelay: 10,
    Variant: PlayerVariant.PLAYER,
    IsCoopGhost: () => false,
    GetPlayerType: () => P.ISAAC,
    GetCollectibleNum: () => 0,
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

describe("tear cap provider D8 record", () => {
  let startSeed: number;
  let useItem: UseItem | undefined;
  // persistent state outlives a mount, as the config does across Exit & Continue
  let stored: Record<string, unknown>;

  const mod = {
    AddCallback: (callback: ModCallback, fn: UseItem) => {
      if (callback === ModCallback.POST_USE_ITEM) {
        useItem = fn;
      }
    },
    AddPriorityCallback: () => undefined,
    RemoveCallback: () => undefined,
  } as unknown as Mod;
  const api = { provider: (p: unknown) => p, stat: { tears: {} } } as unknown as StatsPlusAPI.API;
  const provider = createTearCapProvider(api, mod) as unknown as {
    state: Record<string, { initial(): unknown, persistent?: boolean }>,
    computables: { computeTearCap(player: EntityPlayer, engineDelay?: number): unknown },
    mount(ctx: unknown): () => void,
  };

  function handle(key: string): unknown {
    const memory: Record<string, unknown> = {};
    const store = provider.state[key]!.persistent === true ? stored : memory;
    // ProviderInstance writes initial() for every unset key before mount
    if (!(key in store)) {
      store[key] = provider.state[key]!.initial();
    }
    return {
      current: () => store[key],
      set: (value: unknown) => { store[key] = value; },
      reset: () => { store[key] = provider.state[key]!.initial(); },
    };
  }

  function mount(player: EntityPlayer, playerIndex = 0): () => void {
    return provider.mount({
      player,
      playerIndex,
      state: Object.fromEntries(Object.keys(provider.state).map((key) => [key, handle(key)])),
      computables: provider.computables,
      conditions: { isMax: { setActive: () => undefined } },
    });
  }

  /** The formula reads a cap below it; an unknown formula falls back to the Sad Onion probe. */
  function isFormulaUsed(player: FakePlayer): boolean {
    const cap = provider.computables.computeTearCap(player, 10);
    return cap === 5 && player.AddCollectible.mock.calls.length === 0;
  }

  beforeEach(() => {
    startSeed = 1;
    stored = {};
    vi.stubGlobal("Isaac", { GetChallenge: () => 0 });
    vi.stubGlobal("GetPtrHash", (entity: EntityPlayer) => entity.Index);
    vi.stubGlobal("Game", () => ({ GetSeeds: () => ({ GetStartSeed: () => startSeed }), GetFrameCount: () => 0 }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("D8 used, then the item and its effect gone, keeps the cap unknown", () => {
    const player = fakePlayer();
    mount(player);
    expect(isFormulaUsed(player)).toBe(true);

    useItem!(C.D8, undefined, player);
    expect(isFormulaUsed(player)).toBe(false);
  });

  it("continue keeps the record", () => {
    const before = fakePlayer();
    const unmount = mount(before);
    useItem!(C.D8, undefined, before);
    unmount();

    const after = fakePlayer();
    mount(after);
    expect(isFormulaUsed(after)).toBe(false);
  });

  it("a new run clears the record", () => {
    const before = fakePlayer();
    const unmount = mount(before);
    useItem!(C.D8, undefined, before);
    unmount();

    startSeed = 2;
    const after = fakePlayer();
    mount(after);
    expect(isFormulaUsed(after)).toBe(true);
  });

  it("player 0's D8 use leaves player 1's formula known", () => {
    const first = fakePlayer();
    const second = fakePlayer();
    mount(first, 0);
    const useByFirst = useItem!;
    mount(second, 1);

    useByFirst(C.D8, undefined, first);
    useItem!(C.D8, undefined, first);
    expect(isFormulaUsed(first)).toBe(false);
    expect(isFormulaUsed(second)).toBe(true);
  });

  it("another item leaves the formula known", () => {
    const player = fakePlayer();
    mount(player);
    useItem!(C.D4, undefined, player);
    expect(isFormulaUsed(player)).toBe(true);
  });
});
