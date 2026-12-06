import type { Slot } from "~/loadout/MountedSlot";
import type { ProviderMountServices } from "~/extension/ProviderInstance";
import type { PlayerService } from "~/players/PlayerService";
import { MountedSlot, slotKey } from "~/loadout/MountedSlot";
import { ConditionInstance } from "~/loadout/ConditionInstance";
import { ProviderInstance } from "~/extension/ProviderInstance";
import { getLoadoutEntry } from "~/config/configAccess";
import { CORE_STATS } from "~/core/stats";
import { ErrorWithContext } from "~/errors/ErrorWithContext";

/** Mounts one slot per (kept player, core stat) on every reload and tears them down (spec 4.2, 4.4). */
export class LoadoutService {
  private readonly slots = new Map<string, MountedSlot>();

  public constructor(
    private readonly services: ProviderMountServices,
    private readonly playerService: PlayerService,
  ) {}

  public getMountedSlot(slot: Slot): MountedSlot | undefined {
    return this.slots.get(slotKey(slot));
  }

  public reload(): void {
    this.unregister();

    this.playerService.getPlayers()
      .flatMap((player) => CORE_STATS.map((stat): Slot => ({ stat, player })))
      .forEach((slot) => {
        try {
          this.slots.set(slotKey(slot), this.mount(slot));
        } catch (e: any) {
          throw new ErrorWithContext("Error during loadout entry creation.", {
            playerIndex: slot.player.index,
            stat: slot.stat,
          }, e);
        }
      });
  }

  public unregister(): void {
    this.slots.forEach((mounted) => mounted.unregister());
    this.slots.clear();
  }

  private mount(slot: Slot): MountedSlot {
    const { registry, configService, timeProvider } = this.services;
    const entry = getLoadoutEntry(configService.getConfig(), slot.stat);

    const mountProvider = (ref: typeof entry.primaryProvider): ProviderInstance => (
      new ProviderInstance(registry.resolveProvider(ref), slot.stat, slot.player, this.services)
    );

    const primary = mountProvider(entry.primaryProvider);
    const secondary = mountProvider(entry.secondaryProvider);

    // Companion conditions are checked against the providers actually mounted (after fallback).
    const condition = registry.resolveCondition({
      stat: slot.stat,
      condition: entry.condition,
      primaryProvider: primary.definition.ref,
      secondaryProvider: secondary.definition.ref,
    });

    return new MountedSlot(
      slot,
      new ConditionInstance(timeProvider, slot, condition, [primary, secondary]),
      primary,
      secondary,
    );
  }
}
