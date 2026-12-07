import type * as StatsPlusAPI from "@isaac-stats-plus/api";
import type { Mock } from "vitest";
import {
  CacheFlag,
  CollectibleType as C,
  ModCallback,
  PlayerType as P,
  PlayerVariant,
  WeaponType as W,
} from "isaac-typescript-definitions";
import { SEWING_MACHINE_MOD_NAME } from "~/otherMods/sewingMachine";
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

type EvaluateCache = (this: Mod, player: EntityPlayer, flag: CacheFlag) => void;
interface Entry { Mod: Mod, Priority: number, Param?: number, Function: EvaluateCache }
type Computables = { computeTearCap(player: EntityPlayer, engineDelay?: number, replay?: unknown): unknown };

describe("tear cap provider", () => {
  let startSeed: number;
  let useItem: UseItem | undefined;
  let postUpdate: () => void;
  let callbacks: Entry[];
  // persistent state outlives a mount, as the config does across Exit & Continue
  let stored: Record<string, unknown>;
  let memory: Record<string, unknown>;
  let familiars: unknown[];

  /** Vanilla order: a new callback goes after every entry with Priority <= its own. */
  function addCallback(entry: Entry): void {
    const at = callbacks.findIndex((e) => e.Priority > entry.Priority);
    callbacks.splice(at === -1 ? callbacks.length : at, 0, entry);
  }

  const mod = {
    Name: "Stats+",
    AddCallback: (callback: ModCallback, fn: UseItem & (() => void)) => {
      if (callback === ModCallback.POST_USE_ITEM) {
        useItem = fn;
      } else if (callback === ModCallback.POST_UPDATE) {
        postUpdate = fn;
      }
    },
    AddPriorityCallback: (_callback: ModCallback, priority: number, fn: EvaluateCache) => {
      addCallback({ Mod: mod, Priority: priority, Function: fn });
    },
    RemoveCallback: () => undefined,
  } as unknown as Mod;
  const api = { provider: (p: unknown) => p, stat: { tears: {} } } as unknown as StatsPlusAPI.API;
  const provider = createTearCapProvider(api, mod) as unknown as {
    state: Record<string, { initial(): unknown, persistent?: boolean }>,
    computables: Computables,
    mount(ctx: unknown): () => void,
  };

  function evaluate(player: EntityPlayer, engineDelay: number): void {
    player.MaxFireDelay = engineDelay;
    callbacks.forEach((e) => e.Function.call(e.Mod, player, CacheFlag.FIRE_DELAY));
  }

  function shown(): unknown {
    return memory["maxFireDelay"];
  }

  function handle(key: string): unknown {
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

  function mount(player: EntityPlayer, playerIndex = 0, computables: Computables = provider.computables): () => void {
    return provider.mount({
      player,
      playerIndex,
      state: Object.fromEntries(Object.keys(provider.state).map((key) => [key, handle(key)])),
      computables,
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
    memory = {};
    familiars = [];
    callbacks = [];
    vi.stubGlobal("math", { mininteger: Number.MIN_SAFE_INTEGER, maxinteger: Number.MAX_SAFE_INTEGER });
    vi.stubGlobal("Isaac", {
      GetChallenge: () => 0,
      GetCallbacks: () => callbacks,
      FindByType: () => familiars,
    });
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

  /** Another mod's FIRE_DELAY callback at default priority, by default a checked one; returns its call count. */
  function otherMod(fn: (delay: number) => number, name = SEWING_MACHINE_MOD_NAME): () => number {
    let calls = 0;
    addCallback({
      Mod: { Name: name } as Mod,
      Priority: 0,
      Function: (player) => { calls += 1; player.MaxFireDelay = fn(player.MaxFireDelay); },
    });
    return () => calls;
  }

  it("an unchecked mod's callback is never replayed", () => {
    const player = fakePlayer();
    mount(player);
    const calls = otherMod((d) => d, "Holy Fart");
    evaluate(player, 10);
    expect(calls()).toBe(1);
  });

  it("an unchecked mod that changes the delay shows UNKNOWN", () => {
    const player = fakePlayer();
    mount(player);
    otherMod((d) => d * 0.5, "Holy Fart");
    evaluate(player, 10);
    expect(shown()).toBe("UNKNOWN");
  });

  it("an unchecked mod that leaves the delay alone keeps the cap", () => {
    const player = fakePlayer();
    mount(player);
    otherMod((d) => d, "Holy Fart");
    evaluate(player, 10);
    expect(shown()).toBe(5);
  });

  // Isaac with no items: the cap delay is 5
  it("no other mod shows the formula's result", () => {
    const player = fakePlayer();
    mount(player);
    evaluate(player, 10);
    expect(shown()).toBe(provider.computables.computeTearCap(player, 10));
    expect(shown()).toBe(5);
    evaluate(player, 5);
    expect(shown()).toBe("MAX");
  });

  it("a checked x0.5 mod moves the cap below it and reads MAX at it", () => {
    const player = fakePlayer();
    mount(player);
    otherMod((d) => d * 0.5);
    evaluate(player, 10);
    expect(shown()).toBe(2.5);
    expect(player.MaxFireDelay).toBe(5);
    evaluate(player, 5);
    expect(shown()).toBe("MAX");
  });

  it("a replay that does not give back the final delay shows UNKNOWN", () => {
    const player = fakePlayer();
    mount(player);
    let calls = 0;
    otherMod((d) => { calls += 1; return calls === 1 ? d * 0.5 : d; });
    evaluate(player, 10);
    expect(shown()).toBe("UNKNOWN");
  });

  it("a mod callback before the engine reader shows UNKNOWN without a replay", () => {
    const player = fakePlayer();
    mount(player);
    const calls = otherMod((d) => d);
    callbacks.unshift({ Mod: { Name: "Early" } as Mod, Priority: Number.MIN_SAFE_INTEGER, Function: () => undefined });
    evaluate(player, 10);
    expect(shown()).toBe("UNKNOWN");
    expect(calls()).toBe(1);
  });

  it("a mod error in the replay shows UNKNOWN and restores the final delay", () => {
    const player = fakePlayer();
    mount(player);
    otherMod((d) => {
      if (d === 5) {
        throw new Error("mod error");
      }
      return d * 0.8;
    });
    evaluate(player, 10);
    expect(shown()).toBe("UNKNOWN");
    expect(player.MaxFireDelay).toBe(8);
  });

  it("a write after the evaluation, before POST_UPDATE, shows UNKNOWN", () => {
    const player = fakePlayer();
    mount(player);
    evaluate(player, 10);
    player.MaxFireDelay = 3;
    postUpdate();
    expect(shown()).toBe("UNKNOWN");
  });

  it("POST_UPDATE with no write keeps the cap", () => {
    const player = fakePlayer();
    mount(player);
    evaluate(player, 10);
    postUpdate();
    expect(shown()).toBe(5);
  });

  it("a write followed by a new evaluation shows the replayed cap", () => {
    const player = fakePlayer();
    mount(player);
    evaluate(player, 10);
    player.MaxFireDelay = 3;
    evaluate(player, 8);
    postUpdate();
    expect(shown()).toBe(5);
  });

  it("an evaluation on the POST_UPDATE path clears the write check", () => {
    const player = fakePlayer();
    mount(player);
    evaluate(player, 10);
    player.GetCollectibleNum = (id: C) => (id === C.ROCK_BOTTOM ? 1 : 0);
    evaluate(player, 10);
    player.MaxFireDelay = 3;
    postUpdate();
    expect(shown()).toBe(5);
  });

  it("a replay after a deferred evaluation cancels the POST_UPDATE recompute", () => {
    const player = fakePlayer();
    mount(player);
    otherMod((d) => d * 0.5);
    Object.assign(player, { GetCollectibleNum: (id: C) => (id === C.ROCK_BOTTOM ? 1 : 0) });
    evaluate(player, 10);
    Object.assign(player, { GetCollectibleNum: () => 0 });
    evaluate(player, 10);
    expect(shown()).toBe(2.5);
    // past the recompute throttle
    vi.stubGlobal("Game", () => ({ GetSeeds: () => ({ GetStartSeed: () => startSeed }), GetFrameCount: () => 1_000 }));
    postUpdate();
    expect(shown()).toBe(2.5);
  });

  it("one player's direct write leaves the other player's cap", () => {
    const first = fakePlayer();
    mount(first, 0);
    const firstShown = memory;
    const firstUpdate = postUpdate;
    memory = {};
    const second = fakePlayer();
    mount(second, 1);
    evaluate(first, 10);
    evaluate(second, 10);
    first.MaxFireDelay = 3;
    firstUpdate();
    postUpdate();
    expect(firstShown["maxFireDelay"]).toBe("UNKNOWN");
    expect(shown()).toBe(5);
  });

  it("a player faster than the replayed cap shows UNKNOWN", () => {
    const player = fakePlayer();
    mount(player);
    otherMod((d) => (d <= 5 ? 20 : d));
    evaluate(player, 10);
    expect(shown()).toBe("UNKNOWN");
  });

  const ultraCandle = (
    player: EntityPlayer,
    flames: Partial<Record<"Sewn_paschalCandle_currentFlame" | "Sewn_paschalCandle_vanillaFlame", number>>,
  ): void => {
    vi.stubGlobal("Sewn_API", { IsUltra: (data: { Sewn_Init?: boolean }) => data.Sewn_Init === true });
    familiars = [{ ToFamiliar: () => ({ Player: player, GetData: () => ({ Sewn_Init: true, ...flames }) }) }];
  };

  it.each([
    ["equal flames", 1, 1],
    ["a lower current flame", 0, 1],
  ])("an Ultra Paschal Candle with %s shows the replayed cap", (_, current, vanilla) => {
    const player = fakePlayer();
    ultraCandle(player, { Sewn_paschalCandle_currentFlame: current, Sewn_paschalCandle_vanillaFlame: vanilla });
    mount(player);
    evaluate(player, 10);
    expect(shown()).toBe(5);
  });

  it.each([
    ["a raised flame", { Sewn_paschalCandle_currentFlame: 3, Sewn_paschalCandle_vanillaFlame: 1 }],
    ["no flame data", {}],
  ])("an Ultra Paschal Candle with %s shows UNKNOWN with no replay and no probe", (_, flames) => {
    const player = fakePlayer();
    ultraCandle(player, flames);
    mount(player);
    const calls = otherMod((d) => d);
    evaluate(player, 10);
    expect(shown()).toBe("UNKNOWN");
    expect(calls()).toBe(1);

    useItem!(C.D8, undefined, player);
    expect(provider.computables.computeTearCap(player, 10)).toBe("UNKNOWN");
    expect(player.AddCollectible).not.toHaveBeenCalled();
  });

  it("another player's raised Ultra Paschal Candle leaves the replayed cap", () => {
    const player = fakePlayer();
    ultraCandle(fakePlayer(), { Sewn_paschalCandle_currentFlame: 3, Sewn_paschalCandle_vanillaFlame: 1 });
    mount(player);
    evaluate(player, 10);
    expect(shown()).toBe(5);
  });

  it("shows whatever ctx.computables.computeTearCap returns", () => {
    const player = fakePlayer();
    mount(player, 0, { computeTearCap: () => "UNKNOWN" });
    otherMod((d) => d * 0.5);
    evaluate(player, 10);
    expect(shown()).toBe("UNKNOWN");
  });

  it("replays the cap first and the engine delay last", () => {
    const player = fakePlayer();
    mount(player);
    const seen: number[] = [];
    otherMod((d) => { seen.push(d); return d; });
    evaluate(player, 10);
    expect(seen).toEqual([10, 5, 10]);
  });
});
