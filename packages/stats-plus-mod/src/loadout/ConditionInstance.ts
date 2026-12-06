import type * as StatsPlusAPI from "@isaac-stats-plus/api";
import type { ConditionDefinition } from "~/extension/conditions";
import type { ProviderInstance } from "~/extension/ProviderInstance";
import type { TimeProvider } from "~/render/TimeProvider";
import type { Slot } from "~/loadout/MountedSlot";
import { copyRef } from "~/extension/refs";
import { Time } from "~/metric/Time";

/** One condition instance per slot; flipping records the render time for the crossfade. */
export class ConditionInstance {
  private readonly cleanup: StatsPlusAPI.CleanupFunction | undefined;
  private active = false;
  private lastChange = Time.never();

  public constructor(
    timeProvider: TimeProvider,
    slot: Slot,
    condition: ConditionDefinition,
    providers: ProviderInstance[],
  ) {
    this.cleanup = condition.mount(providers, {
      player: slot.player.entityPlayer,
      playerIndex: slot.player.index,
      stat: copyRef(slot.stat),
      isActive: (): boolean => this.active,
      setActive: (active) => {
        if (active === this.active) {
          return;
        }

        this.active = active;
        this.lastChange = timeProvider.getLastRenderTime();
      },
    });
  }

  public isActive(): boolean {
    return this.active;
  }

  public getLastChange(): Time {
    return this.lastChange;
  }

  public unregister(): void {
    this.cleanup?.();
  }
}
