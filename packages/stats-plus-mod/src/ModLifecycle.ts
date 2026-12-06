import type { API } from "~/extension/API";
import type { ConfigService } from "~/config/ConfigService";
import type { GameService } from "~/GameService";
import type { LoadoutService } from "~/loadout/LoadoutService";
import type { ModCallbackService } from "~/ModCallbackService";
import type { ModConfigMenuService } from "~/menu/ModConfigMenuService";
import type { PlayerService } from "~/players/PlayerService";
import type { Renderer } from "~/render/Renderer";
import type { StatValues } from "~/stats/StatValues";
import { ModCallback } from "isaac-typescript-definitions";
import { ErrorWithContext } from "~/errors/ErrorWithContext";
import { Logger } from "~/Logger";

export interface LifecycleServices {
  modCallbacks: ModCallbackService;
  api: API;
  configService: ConfigService;
  menuService: ModConfigMenuService;
  playerService: PlayerService;
  gameService: GameService;
  statValues: StatValues;
  loadoutService: LoadoutService;
  renderer: Renderer;
}

/** Mod lifecycle: setup, full reload and game-exit teardown (spec 4). */
export class ModLifecycle {
  private readonly logger = Logger.for("ModLifecycle");

  private readonly onPreGameExitListener = this.onPreGameExit.bind(this);

  // Reload requests before setup finishes (the built-in addons' registrations) are dropped; setup reloads once itself.
  private ready = false;

  public constructor(private readonly services: LifecycleServices) {}

  public setup(): void {
    this.services.modCallbacks.addCallback(ModCallback.PRE_GAME_EXIT, this.onPreGameExitListener);
    this.services.api.setup();
    this.ready = true;

    this.logger.info("Requesting an initial mod state reload.");
    this.reload();
    this.logger.info("Initial mod state reload finished.");
  }

  public requestReload(): void {
    if (this.ready) {
      this.reload();
    }
  }

  private reload(): void {
    this.logger.info("Reloading the state of the mod.");
    const {
      configService, menuService, playerService, gameService, statValues, loadoutService, renderer,
    } = this.services;

    try {
      configService.reload();
      menuService.reload();
      playerService.reload();
      gameService.reload();
      statValues.reload();
      loadoutService.reload();
      renderer.reload();

      this.logger.info("Mod state reloaded successfully.");
    } catch (e) {
      throw new ErrorWithContext("Error during the mod state reload", {}, e as Error);
    }
  }

  private onPreGameExit(): void {
    this.logger.info("Unregistering the mod loadout due to the game exit.");

    // The exited run's EntityPlayers are freed; keeping them lets render and cache callbacks touch them before the next reload.
    this.services.playerService.unregister();

    try {
      this.services.loadoutService.unregister();
    } catch (e) {
      throw new ErrorWithContext("Error during the mod loadout unregister.", {}, e as Error);
    }
  }
}
