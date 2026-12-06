import type { MountedSlot, Slot } from "~/loadout/MountedSlot";
import type { LoadoutService } from "~/loadout/LoadoutService";
import type { ProviderInstance } from "~/extension/ProviderInstance";
import type { Player } from "~/players/Player";
import type { PlayerService } from "~/players/PlayerService";
import type { ConfigService } from "~/config/ConfigService";
import type { StatValues } from "~/stats/StatValues";
import type { StatPositions } from "~/render/StatPositions";
import type { TimeProvider } from "~/render/TimeProvider";
import type { ModCallbackService } from "~/ModCallbackService";
import {
  CallbackPriority, LevelStage, ModCallback, PlayerType, RoomType, SeedEffect,
} from "isaac-typescript-definitions";
import { BracketStyle, ProviderColor } from "~/config/Config";
import { CORE_STATS, speed } from "~/core/stats";
import { MetricChange } from "~/metric/MetricChange";
import { Time } from "~/metric/Time";
import { easeOut, linear } from "~/render/TimeProvider";
import { ErrorWithContext } from "~/errors/ErrorWithContext";
import { Logger } from "~/Logger";

type RGB = [number, number, number];
type RGBA = [number, number, number, number];

const MAX_RENDERED_PLAYERS = 2;
const PROVIDER_CHANGE_OPACITY = 0.5;
const PROVIDER_CHANGE_SLIDE_PX = 8;

const POSITIVE_CHANGE_COLOR: RGB = [0, 1, 0];
const NEGATIVE_CHANGE_COLOR: RGB = [1, 0, 0];

const BRACKETS: Record<BracketStyle, [prefix: string, suffix: string]> = {
  [BracketStyle.None]: ["", ""],
  [BracketStyle.Round]: ["(", ")"],
  [BracketStyle.Square]: ["[", "]"],
  [BracketStyle.Curly]: ["{", "}"],
  [BracketStyle.Angle]: ["<", ">"],
};

// Oddity: Grey draws pure white.
const PROVIDER_COLORS: Partial<Record<ProviderColor, RGB>> = {
  [ProviderColor.Grey]: [1, 1, 1],
  [ProviderColor.Red]: [1, 0.568627, 0.568627],
  [ProviderColor.Green]: [0.568627, 1, 0.568627],
  [ProviderColor.Blue]: [0.568627, 0.819608, 1],
  [ProviderColor.Orange]: [1, 0.768627, 0.568627],
  [ProviderColor.Magenta]: [1, 0.568627, 0.819608],
  [ProviderColor.Cyan]: [0.568627, 1, 1],
};

function getProviderColorRGB(color: ProviderColor, player: Player): RGB {
  if (color === ProviderColor.None) {
    return player.isMainPlayer() ? [1, 1, 1] : [1, 0.75, 0.75];
  }

  const rgb = PROVIDER_COLORS[color];
  if (rgb === undefined) {
    throw new ErrorWithContext("Invalid provider color value.", { providerColor: color, type: typeof color });
  }

  return rgb;
}

function withAlpha([r, g, b]: RGB | RGBA, alpha: number): RGBA {
  return [r, g, b, alpha];
}

/** Draws provider values and change popups next to the vanilla stat HUD. */
export class Renderer {
  private readonly logger = Logger.for("Renderer");

  private readonly onPostRenderCallback = this.onPostRender.bind(this);
  private readonly font = Font();

  public constructor(
    private readonly game: Game,
    private readonly modCallbacks: ModCallbackService,
    private readonly timeProvider: TimeProvider,
    private readonly playerService: PlayerService,
    private readonly configService: ConfigService,
    private readonly loadoutService: LoadoutService,
    private readonly statValues: StatValues,
    private readonly positions: StatPositions,
  ) {
    this.font.Load("font/luaminioutlined.fnt");
  }

  public reload(): void {
    this.timeProvider.reload();

    this.modCallbacks.removeCallback(ModCallback.POST_RENDER, this.onPostRenderCallback);
    this.modCallbacks.addPriorityCallback(
      ModCallback.POST_RENDER,
      CallbackPriority.IMPORTANT,
      this.onPostRenderCallback,
    );
  }

  private onPostRender(): void {
    if (!this.isHudVisible()) {
      return;
    }

    try {
      this.render();
    } catch (e) {
      this.logger.error("Error during render.", e);
      throw e;
    }
  }

  // Based on https://github.com/Sectimus/isaac-planetarium-chance/blob/2360aede25d239a35a927bbf55c27af2a473149d/main.lua#L120
  private isHudVisible(): boolean {
    return (
      Options.FoundHUD
      && this.game.GetHUD().IsVisible()
      && (
        this.game.GetRoom().GetType() !== RoomType.DUNGEON
        || this.game.GetLevel().GetAbsoluteStage() !== LevelStage.HOME
      )
      && !this.game.GetSeeds().HasSeedEffect(SeedEffect.NO_HUD)
    );
  }

  private render(): void {
    // Oddity: players past the second still get slots, but are never drawn.
    this.playerService.getPlayers().slice(0, MAX_RENDERED_PLAYERS).forEach((player) => {
      CORE_STATS.forEach((stat) => {
        // Jacob & Esau share one speed stat, drawn for Jacob only.
        if (stat === speed && player.entityPlayer.GetPlayerType() === PlayerType.ESAU) {
          return;
        }

        this.renderSlot({ stat, player });
      });
    });
  }

  private renderSlot(slot: Slot): void {
    const mounted = this.loadoutService.getMountedSlot(slot);
    if (mounted === undefined) {
      this.logger.warn("No loadout entry found for the given stat slot.", {
        playerIndex: slot.player.index,
        stat: slot.stat,
      });
      return;
    }

    this.renderValue(mounted);
    this.renderChange(mounted);
  }

  private renderValue(mounted: MountedSlot): void {
    const active = mounted.getActiveProvider();
    const inactive = mounted.getInactiveProvider();
    const formattedValue = active.getValue()?.getFormattedValue() ?? inactive.getValue()?.getFormattedValue();
    if (formattedValue === undefined) {
      return;
    }

    const [x, y] = this.positions.getPosition(mounted.slot, this.statValues.get(mounted.slot)?.getFormattedValue());
    const { player } = mounted.slot;
    const previousColor = withAlpha(getProviderColorRGB(inactive.getColor(), player), this.getValueOpacity(inactive));
    const currentColor = withAlpha(getProviderColorRGB(active.getColor(), player), this.getValueOpacity(active));

    this.draw(this.withBrackets(formattedValue), x, y, this.crossfade(mounted, previousColor, currentColor));
  }

  private renderChange(mounted: MountedSlot): void {
    if (!this.configService.getConfig().appearance.showProviderChanges) {
      return;
    }

    const ANIMATION_START_TIME = MetricChange.ANIMATION_DURATION.plus(Time.ms(1_000));
    const FADE_IN_DURATION = Time.ms(500);
    const FADE_OUT_DURATION = Time.ms(750);
    const SLIDE_IN_DURATION = Time.ms(400);

    const changesSince = this.timeProvider.getLastRenderTime()
      .minus(ANIMATION_START_TIME)
      .minus(FADE_IN_DURATION)
      .minus(FADE_OUT_DURATION);

    const statChange = this.statValues.get(mounted.slot)?.getChangeAt(changesSince);
    const activeValue = mounted.getActiveProvider().getValue();
    const activeChange = activeValue?.getChangeAt(changesSince);
    const inactiveValue = mounted.getInactiveProvider().getValue();
    const inactiveChange = inactiveValue?.getChangeAt(changesSince);

    // Meant to wait until the vanilla stat popup is gone (its length is assumed, not observed).
    const fadeIn = this.timeProvider.interpolate({
      output: [0, 1],
      easing: linear,
      duration: FADE_IN_DURATION,
      start: Time.max(
        statChange?.lastUpdate.plus(ANIMATION_START_TIME),
        activeChange?.lastUpdate.minus(FADE_OUT_DURATION),
        activeValue?.getChangeStartTime().plus(FADE_IN_DURATION),
      ),
    });

    const fadeOut = this.timeProvider.interpolate({
      output: [1, 0],
      easing: linear,
      duration: FADE_OUT_DURATION,
      start: fadeIn.finishTime.plus(MetricChange.ANIMATION_DURATION),
    });

    const slideIn = this.timeProvider.interpolate({
      output: [0, PROVIDER_CHANGE_SLIDE_PX],
      easing: easeOut,
      duration: SLIDE_IN_DURATION,
      start: fadeIn.startTime,
    });

    const fade = fadeIn.value * fadeOut.value;
    const previousColor = this.getChangeColor(
      inactiveChange?.isPositive ?? activeChange?.isPositive ?? false,
      this.getChangeOpacity(inactiveChange) * fade,
    );

    const currentColor = this.getChangeColor(
      activeChange?.isPositive ?? inactiveChange?.isPositive ?? false,
      this.getChangeOpacity(activeChange) * fade,
    );

    const color = this.crossfade(mounted, previousColor, currentColor);

    const providerValue = activeValue?.getFormattedValue() ?? inactiveValue?.getFormattedValue();
    const providerChange = activeChange?.formattedValue ?? inactiveChange?.formattedValue;
    if (providerValue === undefined || providerChange === undefined) {
      return;
    }

    const statText = this.statValues.get(mounted.slot)?.getFormattedValue();
    const providerText = this.withBrackets(providerValue);
    const [x, y] = this.positions.getPosition(
      mounted.slot,
      (statText === undefined) ? providerText : `${statText}${providerText}`,
    );

    this.draw(this.withBrackets(providerChange), x + slideIn.value, y, color);
  }

  /** Run-start fade, stat-change duck and the condition crossfade, applied to both colours. */
  private crossfade(mounted: MountedSlot, previous: RGBA, current: RGBA): RGBA {
    const runStart = this.timeProvider.interpolate({
      output: [0, 1],
      easing: linear,
      duration: Time.ms(150),
      start: Time.ms(250),
    });

    const statChangeDuck = this.timeProvider.interpolate({
      output: [0, 1],
      easing: linear,
      duration: Time.ms(500),
      start: this.statValues.get(mounted.slot)?.getChange().lastUpdate.plus(MetricChange.ANIMATION_DURATION),
    });

    const fade = runStart.value * statChangeDuck.value;
    return this.timeProvider.interpolate({
      output: [withAlpha(previous, previous[3] * fade), withAlpha(current, current[3] * fade)],
      easing: linear,
      duration: Time.ms(150),
      start: mounted.condition.getLastChange(),
    }).value as RGBA;
  }

  private draw(text: string, x: number, y: number, [r, g, b, a]: RGBA): void {
    this.font.DrawStringUTF8(text, x, y, KColor(r, g, b, a), 0, false);
  }

  private getChangeOpacity(change: MetricChange<unknown> | undefined): number {
    return (change?.formattedValue === undefined) ? 0 : PROVIDER_CHANGE_OPACITY;
  }

  private getValueOpacity(provider: ProviderInstance): number {
    return (provider.getValue()?.getFormattedValue() === undefined)
      ? 0
      : this.configService.getConfig().appearance.textOpacity;
  }

  private getChangeColor(isPositive: boolean, opacity: number): RGBA {
    return withAlpha(isPositive ? POSITIVE_CHANGE_COLOR : NEGATIVE_CHANGE_COLOR, opacity);
  }

  private withBrackets(value: string): string {
    const { bracketStyle } = this.configService.getConfig().appearance;
    const brackets = BRACKETS[bracketStyle] as [string, string] | undefined;
    if (brackets === undefined) {
      throw new ErrorWithContext("Unknown bracket style.", { bracketStyle, bracketStyleType: typeof bracketStyle });
    }

    return `${brackets[0]}${value}${brackets[1]}`;
  }
}
