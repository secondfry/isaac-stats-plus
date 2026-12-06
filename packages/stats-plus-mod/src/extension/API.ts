import type * as StatsPlusAPI from "@isaac-stats-plus/api";
import type { ExtensionRegistry } from "~/extension/ExtensionRegistry";
import type { ModCallbackService } from "~/ModCallbackService";
import { ModCallback } from "isaac-typescript-definitions";
import { ProviderDefinition } from "~/extension/ProviderDefinition";
import { createStandaloneCondition } from "~/extension/conditions";
import {
  validateAddon,
  validateMiddleware,
  validateProvider,
  validateRangeSetting,
  validateSelectSetting,
  validateStandaloneCondition,
  validateToggleSetting,
} from "~/extension/validateApi";
import { copyRef, refsEqual } from "~/extension/refs";
import {
  damage, luck, range, shotSpeed, speed, tears,
} from "~/core/stats";
import { Logger } from "~/Logger";

/** The object addons receive in their `STATS_PLUS_REGISTER` callback. */
export class API implements StatsPlusAPI.API {
  public readonly settings = {
    toggle: (options: StatsPlusAPI.ToggleSettingOptions): StatsPlusAPI.ToggleSetting => (
      validateToggleSetting({ ...options, type: "TOGGLE" })
    ),
    select: <TOption extends StatsPlusAPI.SelectSettingAllowedValue>(
      options: StatsPlusAPI.SelectSettingOptions<TOption>,
    ): StatsPlusAPI.SelectSetting<TOption> => validateSelectSetting({ ...options, type: "SELECT" }),
    range: (options: StatsPlusAPI.RangeSettingOptions): StatsPlusAPI.RangeSetting => (
      validateRangeSetting({ ...options, type: "RANGE" })
    ),
  };

  public readonly stat = {
    speed: copyRef(speed),
    tears: copyRef(tears),
    damage: copyRef(damage),
    range: copyRef(range),
    shotSpeed: copyRef(shotSpeed),
    luck: copyRef(luck),
  };

  private readonly logger = Logger.for("API");

  public constructor(
    private readonly mod: Mod,
    private readonly isaac: typeof Isaac,
    private readonly modCallbacks: ModCallbackService,
    private readonly registry: ExtensionRegistry,
    private readonly requestReload: () => void,
  ) {}

  /** Runs pending registrations now and on every update for the whole session. */
  public setup(): void {
    this.processRegisterCallbacks();
    this.modCallbacks.addCallback(ModCallback.POST_UPDATE, this.processRegisterCallbacks.bind(this));
  }

  public middleware<TArgs extends unknown[], TReturnType>(
    middleware: StatsPlusAPI.Middleware<TArgs, TReturnType>,
  ): StatsPlusAPI.Middleware<TArgs, TReturnType> {
    return validateMiddleware(middleware);
  }

  public provider<
    TDisplayValue,
    TComputableList extends StatsPlusAPI.ComputableListDefinition = {},
    TCompanionConditionList extends StatsPlusAPI.CompanionConditionListDefinition = {},
    TSettings extends StatsPlusAPI.SettingListDefinition = {},
    TState extends StatsPlusAPI.StateListDefinition = {},
  >(
    provider: StatsPlusAPI.Provider<TDisplayValue, TComputableList, TCompanionConditionList, TSettings, TState>,
  ): StatsPlusAPI.Provider<TDisplayValue, TComputableList, TCompanionConditionList, TSettings, TState> {
    return validateProvider(provider);
  }

  public condition(condition: StatsPlusAPI.StandaloneConditionDefinition): StatsPlusAPI.StandaloneConditionDefinition {
    return validateStandaloneCondition(condition);
  }

  /** Errors are logged and swallowed; whatever registered before the error stays, and no reload is requested. */
  public register(unvalidatedAddon: StatsPlusAPI.Addon): void {
    try {
      const addon = validateAddon(unvalidatedAddon);

      addon.middleware?.forEach((middleware) => {
        this.registry.registerMiddleware({ ref: { addon: addon.id, id: middleware.id }, middleware });
      });

      addon.providers?.forEach((provider) => {
        this.registry.registerProvider(new ProviderDefinition(addon.id, provider));
      });

      addon.conditions?.forEach((condition) => {
        this.registry.registerStandaloneCondition(createStandaloneCondition(addon.id, condition));
      });

      this.logger.info("Requesting a full reload due to an addon register.");
      this.requestReload();
    } catch (e) {
      this.logger.error("An error occured during addon registration", e);
    }
  }

  public compareComputableRefs(first: StatsPlusAPI.ComputableRef, second: StatsPlusAPI.ComputableRef): boolean {
    return this.compareExtensionRefs(first.provider, second.provider) && first.computable === second.computable;
  }

  public compareExtensionRefs(first: StatsPlusAPI.ExtensionRef, second: StatsPlusAPI.ExtensionRef): boolean {
    return refsEqual(first, second);
  }

  // Known bug: removes callbacks while iterating the list GetCallbacks returned; if that list is live, the other pending addons wait until the next update.
  private processRegisterCallbacks(): void {
    this.isaac.GetCallbacks("STATS_PLUS_REGISTER", true).forEach((callback) => {
      if (callback === undefined) {
        return;
      }

      try {
        callback.Function(this);
      } catch (e) {
        this.logger.warn("An error occured while executing 'STATS_PLUS_REGISTER' callback", { err: e });
      } finally {
        this.mod.RemoveCallback("STATS_PLUS_REGISTER", callback.Function);
      }
    });
  }
}
