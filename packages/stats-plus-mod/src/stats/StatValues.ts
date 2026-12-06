import type { ExtensionRef } from "~/extension/refs";
import type { Slot } from "~/loadout/MountedSlot";
import type { Player } from "~/players/Player";
import type { PlayerService } from "~/players/PlayerService";
import type { TimeProvider } from "~/render/TimeProvider";
import type { ModCallbackService } from "~/ModCallbackService";
import { ModCallback } from "isaac-typescript-definitions";
import { toFixedFormatted } from "@isaac-stats-plus/common";
import { MetricValue } from "~/metric/MetricValue";
import { MetricChange } from "~/metric/MetricChange";
import { slotKey } from "~/loadout/MountedSlot";
import { isRepentancePlus } from "~/GameService";
import {
  CORE_STATS, damage, luck, range, shotSpeed, speed, tears,
} from "~/core/stats";
import { ErrorWithContext } from "~/errors/ErrorWithContext";

function readStat(entityPlayer: EntityPlayer, stat: ExtensionRef): number {
  if (stat === speed) return Math.min(2, entityPlayer.MoveSpeed);
  if (stat === tears) return 30 / (entityPlayer.MaxFireDelay + 1);
  if (stat === damage) return entityPlayer.Damage;
  if (stat === range) return entityPlayer.TearRange / 40;
  if (stat === shotSpeed) return entityPlayer.ShotSpeed;
  if (stat === luck) return entityPlayer.Luck;

  throw new ErrorWithContext("Unsupported stat.", { stat });
}

/** Stats+'s own copy of the HUD stat numbers, for layout and timing only. */
export class StatValues {
  private readonly values = new Map<string, MetricValue<number>>();

  private readonly onCacheEvaluationCallback = this.onCacheEvaluation.bind(this);
  private readonly onPostUpdateCallback = this.onPostUpdate.bind(this);

  private playersToUpdate = new Set<Player>();

  public constructor(
    private readonly modCallbacks: ModCallbackService,
    private readonly timeProvider: TimeProvider,
    private readonly playerService: PlayerService,
  ) {}

  public reload(): void {
    this.values.clear();
    this.playersToUpdate = new Set(this.playerService.getPlayers());

    this.modCallbacks.removeCallback(ModCallback.EVALUATE_CACHE, this.onCacheEvaluationCallback);
    this.modCallbacks.removeCallback(ModCallback.POST_UPDATE, this.onPostUpdateCallback);

    this.modCallbacks.addCallback(ModCallback.POST_UPDATE, this.onPostUpdateCallback);
    this.modCallbacks.addCallback(ModCallback.EVALUATE_CACHE, this.onCacheEvaluationCallback);
  }

  public get(slot: Slot): MetricValue<number> | undefined {
    return this.values.get(slotKey(slot));
  }

  private onCacheEvaluation(entityPlayer: EntityPlayer): void {
    const player = this.playerService.getPlayerByEntity(entityPlayer);
    if (player !== undefined) {
      this.playersToUpdate.add(player);
    }
  }

  private onPostUpdate(): void {
    this.playersToUpdate.forEach((player) => this.updatePlayer(player));
    this.playersToUpdate.clear();
  }

  private updatePlayer(player: Player): void {
    CORE_STATS.forEach((stat) => {
      const key = slotKey({ stat, player });
      const value = readStat(player.entityPlayer, stat);
      const current = this.values.get(key);

      if (current === undefined) {
        this.values.set(key, this.createValue(value));
        return;
      }

      if (value !== current.getValue()) {
        current.setValue(value, this.timeProvider.getLastRenderTime());
      }
    });
  }

  private createValue(initial: number): MetricValue<number> {
    return new MetricValue({
      initial,
      formatValue: (value) => toFixedFormatted(value, 2),
      computeChange: (prev, next) => {
        const change = next - prev;
        // Assumed, not observed in game: Repentance+'s HUD shows a stat popup even for a zero change.
        if (change === 0 && !isRepentancePlus()) {
          return MetricChange.empty(this.timeProvider.getLastRenderTime());
        }

        return new MetricChange(change, toFixedFormatted(change, 2), change > 0, this.timeProvider.getLastRenderTime());
      },
    });
  }
}
