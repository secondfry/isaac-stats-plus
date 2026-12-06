import type { ExtensionRef } from "~/extension/refs";
import type { ProviderInstance } from "~/extension/ProviderInstance";
import type { ConditionInstance } from "~/loadout/ConditionInstance";
import type { Player } from "~/players/Player";
import { refKey } from "~/extension/refs";

/** A (stat, Stats+ player) pair (spec 2). */
export interface Slot {
  stat: ExtensionRef;
  player: Player;
}

export function slotKey(slot: Slot): string {
  return `${refKey(slot.stat)}|${slot.player.index}`;
}

/** A slot with its condition and its primary and secondary provider instances. */
export class MountedSlot {
  public constructor(
    public readonly slot: Slot,
    public readonly condition: ConditionInstance,
    public readonly primaryProvider: ProviderInstance,
    public readonly secondaryProvider: ProviderInstance,
  ) {}

  public getActiveProvider(): ProviderInstance {
    return this.condition.isActive() ? this.primaryProvider : this.secondaryProvider;
  }

  public getInactiveProvider(): ProviderInstance {
    return this.condition.isActive() ? this.secondaryProvider : this.primaryProvider;
  }

  public unregister(): void {
    this.condition.unregister();
    this.primaryProvider.unregister();
    this.secondaryProvider.unregister();
  }
}
