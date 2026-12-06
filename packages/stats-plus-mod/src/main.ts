import { registerEssentialsAddon } from "@isaac-stats-plus/essentials-addon";
import * as json from "json";
import { ModLifecycle } from "~/ModLifecycle";
import { API } from "~/extension/API";
import { ExtensionRegistry } from "~/extension/ExtensionRegistry";
import { ConfigService } from "~/config/ConfigService";
import { GameService } from "~/GameService";
import { LoadoutService } from "~/loadout/LoadoutService";
import { MENU_SECTIONS } from "~/menu/menuSections";
import { ModCallbackService } from "~/ModCallbackService";
import { ModConfigMenuService } from "~/menu/ModConfigMenuService";
import { PlayerService } from "~/players/PlayerService";
import { Renderer } from "~/render/Renderer";
import { StatPositions } from "~/render/StatPositions";
import { TimeProvider } from "~/render/TimeProvider";
import { StatValues } from "~/stats/StatValues";
import { registerCoreAddon } from "~/core/registerCoreAddon";
import { Logger } from "~/Logger";
import { ErrorWithContext } from "~/errors/ErrorWithContext";
import { jsonSerializer } from "~/jsonSerializer";

// Composition root: every service is built here, once.
try {
  const logger = Logger.for("main");
  const mod = RegisterMod("stats-plus", 1);
  const game = Game();

  logger.debug("Registering the core addon...");
  registerCoreAddon(mod);

  logger.debug("Registering the essentials addon...");
  registerEssentialsAddon(mod, json);

  // eslint-disable-next-line prefer-const -- the services below need a reload hook before the lifecycle exists.
  let lifecycle: ModLifecycle | undefined;
  const requestReload = (): void => lifecycle?.requestReload();

  const modCallbacks = new ModCallbackService(mod);
  const registry = new ExtensionRegistry(modCallbacks);
  const configService = new ConfigService(mod, requestReload);
  const timeProvider = new TimeProvider(modCallbacks, game, Isaac);
  const playerService = new PlayerService(Isaac, game, modCallbacks, requestReload);
  const gameService = new GameService(modCallbacks, Isaac);
  const statValues = new StatValues(modCallbacks, timeProvider, playerService);
  const loadoutService = new LoadoutService({ registry, configService, timeProvider }, playerService);
  const menuService = new ModConfigMenuService(
    modCallbacks,
    () => ((MCM?.AddSetting !== undefined) ? MCM : ModConfigMenu),
    { configService, registry },
    MENU_SECTIONS,
  );
  const positions = new StatPositions(Isaac, game, playerService, configService, gameService);
  const renderer = new Renderer(
    game,
    modCallbacks,
    timeProvider,
    playerService,
    configService,
    loadoutService,
    statValues,
    positions,
  );
  const api = new API(mod, Isaac, modCallbacks, registry, requestReload);

  lifecycle = new ModLifecycle({
    modCallbacks, api, configService, menuService, playerService, gameService, statValues, loadoutService, renderer,
  });

  logger.debug("Setting up the mod lifecycle...");
  lifecycle.setup();
  logger.debug("Mod lifecycle ready.");
} catch (e) {
  const message = new ErrorWithContext("Uncaught error", {}, e).getFullMessage(jsonSerializer);
  Isaac.DebugString(`(FATAL) [Stats+] ${message}`);
  // eslint-disable-next-line @typescript-eslint/no-throw-literal -- Isaac expects a string to be thrown
  throw message;
}
