import type * as StatsPlusAPI from "@isaac-stats-plus/api";
import type { ExtensionRef } from "~/extension/refs";
import type { ProviderDefinition } from "~/extension/ProviderDefinition";
import type { ProviderSetting } from "~/extension/settings";
import type { ExtensionRegistry } from "~/extension/ExtensionRegistry";
import type { ConfigService } from "~/config/ConfigService";
import type { TimeProvider } from "~/render/TimeProvider";
import type { Player } from "~/players/Player";
import type { ProviderColor } from "~/config/Config";
import { copyRef } from "~/extension/refs";
import { toAPIColor } from "~/extension/ProviderDefinition";
import { decodeSetting, getInitialSettingValue } from "~/extension/settings";
import { findProviderSettings, getProviderState, setProviderState } from "~/config/configAccess";
import { MetricChange } from "~/metric/MetricChange";
import { MetricValue } from "~/metric/MetricValue";
import { ErrorWithContext } from "~/errors/ErrorWithContext";
import { jsonSerializer } from "~/jsonSerializer";
import { Logger } from "~/Logger";

const logger = Logger.for("ProviderInstance");

/** What a provider instance needs from the rest of the mod. */
export interface ProviderMountServices {
  registry: ExtensionRegistry;
  configService: ConfigService;
  timeProvider: TimeProvider;
}

type AnyState = StatsPlusAPI.State<unknown>;

interface StateStorage {
  get(): unknown;
  set(value: unknown): void;
}

/** The stored colour, else the provider's preferred one (spec 6.3). */
export function getProviderColor(configService: ConfigService, provider: ProviderDefinition): ProviderColor {
  return findProviderSettings(configService.getConfig(), provider.ref)?.color ?? provider.preferredColor;
}

/** The stored value decoded, else the setting's initial value (spec 6.3). */
export function getSettingValue(
  configService: ConfigService,
  provider: ExtensionRef,
  setting: ProviderSetting,
): unknown {
  const encoded = findProviderSettings(configService.getConfig(), provider)?.custom[setting.key];
  return (encoded === undefined) ? getInitialSettingValue(setting) : decodeSetting(setting, encoded);
}

function resolveComputables(provider: ProviderDefinition, registry: ExtensionRegistry): Record<string, unknown> {
  const resolved: Record<string, unknown> = {};

  Object.entries(provider.provider.computables ?? {}).forEach(([key, definition]) => {
    const name = key as string;
    const computable = registry.getComputable(provider.ref, name);
    const fn = definition as (...args: unknown[]) => unknown;

    resolved[name] = (...args: unknown[]): unknown => {
      try {
        return computable.compute(args, fn.apply(resolved, args));
      } catch (e) {
        logger.error("Error while executing a computable", e, {
          addonId: provider.ref.addon,
          providerId: provider.ref.id,
          computableName: name,
        });

        throw e;
      }
    };
  });

  return resolved;
}

/** Persistent state lives in the config, keyed by (provider, key) only; memory state per instance (spec 6.4). */
function createStorage(
  provider: ProviderDefinition,
  key: string,
  state: AnyState,
  configService: ConfigService,
): StateStorage {
  if (state.persistent !== true) {
    let value: unknown;
    return {
      get: () => value,
      set: (next) => { value = next; },
    };
  }

  const encoder = state.encoder ?? jsonSerializer;
  return {
    get: () => {
      const encoded = getProviderState(configService.getConfig(), provider.ref, key);
      if (encoded === undefined) {
        return undefined;
      }

      try {
        return encoder.decode(encoded);
      } catch (e) {
        logger.error("Failed to decode provider state, returning initial state instead.", e);
        return state.initial();
      }
    },
    set: (value) => {
      configService.updateConfig((config) => {
        let encoded: string;
        try {
          encoded = encoder.encode(value);
        } catch (e) {
          logger.error("Failed to encode provider state.", e);
          throw e;
        }

        setProviderState(config, provider.ref, key, encoded);
      });
    },
  };
}

function findDisplayStateKey(provider: ProviderDefinition, stateList: Record<string, AnyState>): string | undefined {
  const displayState = provider.provider.display.value.get(stateList);
  if (displayState === undefined) {
    return undefined;
  }

  const key = Object.keys(stateList).find((candidate) => stateList[candidate] === displayState);
  if (key === undefined) {
    throw new ErrorWithContext("Could not find a key for the provider display state.", {
      addonId: provider.ref.addon,
      providerId: provider.ref.id,
    });
  }

  return key;
}

function createDisplayMetric(
  provider: ProviderDefinition,
  initial: unknown,
  timeProvider: TimeProvider,
): MetricValue<unknown> {
  const { display } = provider.provider;

  return new MetricValue<unknown>({
    initial,
    formatValue: (value) => display.value.format(value),
    computeChange: (prev, next) => {
      const now = timeProvider.getLastRenderTime();
      const value = display.change?.compute(prev, next);
      if (value === undefined) {
        return MetricChange.empty(now);
      }

      // Oddity 3: here a missing isPositive means "not positive".
      const isPositive = display.change?.isPositive?.(value) ?? false;
      return new MetricChange(value, display.change?.format(value, isPositive), isPositive, now);
    },
  });
}

/** One mounted provider for one slot (spec 8.4). */
export class ProviderInstance {
  private readonly companionConditions = new Map<string, StatsPlusAPI.CompanionConditionContext>();
  private readonly color: ProviderColor;
  private readonly cleanup: StatsPlusAPI.CleanupFunction | undefined;
  private displayMetric: MetricValue<unknown> | undefined;

  public constructor(
    public readonly definition: ProviderDefinition,
    stat: ExtensionRef,
    player: Player,
    { registry, configService, timeProvider }: ProviderMountServices,
  ) {
    const computables = resolveComputables(definition, registry);
    const conditions = this.resolveCompanionConditions();
    this.color = getProviderColor(configService, definition);
    const settings = {
      color: toAPIColor(this.color),
      custom: Object.fromEntries(definition.getSettings().map((setting) => [
        setting.key,
        getSettingValue(configService, definition.ref, setting),
      ])),
    };

    const stateList = (definition.provider.state ?? {}) as Record<string, AnyState>;
    const storages = Object.entries(stateList).map(([key, state]) => {
      const storage = createStorage(definition, key, state, configService);
      if (storage.get() === undefined) {
        storage.set(state.initial());
      }

      return [key, state, storage] as const;
    });

    const displayKey = findDisplayStateKey(definition, stateList);
    const state = Object.fromEntries(storages.map(([key, definitionState, storage]) => [
      key,
      this.createStateHandle(key === displayKey, definitionState, storage, timeProvider),
    ]));

    this.cleanup = this.mount({
      player: player.entityPlayer,
      playerIndex: player.index,
      stat: copyRef(stat),
      computables,
      conditions,
      settings,
      state,
    });
  }

  /** The display state's metric; undefined when the provider shows nothing. */
  public getValue(): MetricValue<unknown> | undefined {
    return this.displayMetric;
  }

  public getColor(): ProviderColor {
    return this.color;
  }

  public isCompanionConditionActive(id: string): boolean {
    return this.companionConditions.get(id)?.isActive() ?? false;
  }

  public unregister(): void {
    this.cleanup?.();
  }

  private createStateHandle(
    isDisplay: boolean,
    state: AnyState,
    storage: StateStorage,
    timeProvider: TimeProvider,
  ): StatsPlusAPI.StateHandle<unknown> {
    const current = (): unknown => storage.get() ?? state.initial();
    if (!isDisplay) {
      return {
        current,
        reset: () => storage.set(state.initial()),
        set: (value) => storage.set(value),
      };
    }

    const metric = createDisplayMetric(this.definition, current(), timeProvider);
    this.displayMetric = metric;

    const setDisplayed = (value: unknown, silent?: boolean): void => {
      metric.setValue(value, timeProvider.getLastRenderTime(), silent);
      storage.set(value);
    };

    return {
      current,
      reset: (silent) => setDisplayed(state.initial(), silent),
      set: (value, silent) => setDisplayed(value, silent),
    };
  }

  private resolveCompanionConditions(): Record<string, StatsPlusAPI.CompanionConditionContext> {
    return Object.fromEntries(this.definition.getCompanionConditions().map(([key, condition]) => {
      let active = false;
      const context: StatsPlusAPI.CompanionConditionContext = {
        id: condition.id,
        isActive: () => active,
        setActive: (value) => { active = value; },
      };

      this.companionConditions.set(condition.id, context);
      return [key, context];
    }));
  }

  private mount(context: StatsPlusAPI.ProviderContext<any, any, any, any>): StatsPlusAPI.CleanupFunction | undefined {
    try {
      return this.definition.provider.mount(context);
    } catch (e) {
      const { ref } = this.definition;
      logger.error("Error during provider mount", e, { addonId: ref.addon, providerId: ref.id });
      return undefined;
    }
  }
}
