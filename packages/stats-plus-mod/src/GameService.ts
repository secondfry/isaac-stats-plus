import type { ModCallbackService } from "~/ModCallbackService";
import { ModCallback } from "isaac-typescript-definitions";

/** Repentance+ detection; assumes (not observed in game) that only Repentance+ defines Options.JacobEsauControls. */
export function isRepentancePlus(): boolean {
  return Options.JacobEsauControls !== undefined;
}

/** Run-start facts: whether achievements are enabled. */
export class GameService {
  private readonly onPostGameStartedListener = this.onPostGameStarted.bind(this);

  // Known bug: starts false after a Lua reload mid-run, until the next game start.
  private achievementsEnabled = false;

  public constructor(
    private readonly modCallbacks: ModCallbackService,
    private readonly isaac: typeof Isaac,
  ) {}

  public areAchievementsEnabled(): boolean {
    return this.achievementsEnabled;
  }

  public reload(): void {
    this.modCallbacks.removeCallback(ModCallback.POST_GAME_STARTED, this.onPostGameStartedListener);
    this.modCallbacks.addCallback(ModCallback.POST_GAME_STARTED, this.onPostGameStartedListener);
  }

  // Source: https://github.com/Sectimus/isaac-planetarium-chance/blob/b703c0e0bf28f3d3f6252b829e7ec6adb6d1d7d2/main.lua#L308
  private onPostGameStarted(): void {
    const machine = this.isaac.Spawn(6, 11, 0, Vector(0, 0), Vector(0, 0), undefined);
    const achievementsEnabled = machine.Exists();
    machine.Remove();

    this.achievementsEnabled = achievementsEnabled;
  }
}
