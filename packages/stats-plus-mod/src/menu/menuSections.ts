import type { ConfigService } from "~/config/ConfigService";
import type { ExtensionRegistry } from "~/extension/ExtensionRegistry";
import type { ProviderDefinition } from "~/extension/ProviderDefinition";
import type { ProviderSetting } from "~/extension/settings";
import type { ConditionRef, ExtensionRef } from "~/extension/refs";
import type { MenuOption, ModConfigMenuPage } from "~/menu/ModConfigMenuPage";
import type { AppearanceConfig, Config } from "~/config/Config";
import { toFixedFormatted } from "@isaac-stats-plus/common";
import {
  BracketStyle, ProviderColor, SPACING_RANGE, TEXT_OPACITY_RANGE,
} from "~/config/Config";
import { ensureProviderSettings, getLoadoutEntry, getProvidersInUse } from "~/config/configAccess";
import { encodeSetting } from "~/extension/settings";
import { getProviderColor, getSettingValue } from "~/extension/ProviderInstance";
import {
  conditionKey, isAlwaysCondition, isCoreRef, refKey,
} from "~/extension/refs";
import { CORE_STATS, CORE_STAT_NAMES } from "~/core/stats";
import { APPLICATION_VERSION } from "~/applicationConstants";
import { ErrorWithContext } from "~/errors/ErrorWithContext";
import { LogLevel, Logger } from "~/Logger";

export interface MenuServices {
  configService: ConfigService;
  registry: ExtensionRegistry;
}

/** A subcategory of the Stats+ page. */
export interface MenuSection {
  name: string;
  register(page: ModConfigMenuPage, services: MenuServices): void;
}

const logger = Logger.for("Menu");

const COLOR_OPTIONS: MenuOption<ProviderColor>[] = [
  { name: "None", value: ProviderColor.None },
  { name: "Grey", value: ProviderColor.Grey },
  { name: "Red", value: ProviderColor.Red },
  { name: "Green", value: ProviderColor.Green },
  { name: "Blue", value: ProviderColor.Blue },
  { name: "Orange", value: ProviderColor.Orange },
  { name: "Magenta", value: ProviderColor.Magenta },
  { name: "Cyan", value: ProviderColor.Cyan },
];

function registerGeneral(page: ModConfigMenuPage, { configService }: MenuServices): void {
  const config = (): Config => configService.getConfig();
  const change = (patch: Partial<Config>): void => configService.updateConfigAndReload((next) => {
    Object.assign(next, patch);
  });
  const changeAppearance = (patch: Partial<AppearanceConfig>): void => configService.updateConfigAndReload((next) => {
    Object.assign(next.appearance, patch);
  });

  page
    .heading("Mod Information")
    .readonly("Version", APPLICATION_VERSION)
    .select({
      name: "Log Level",
      description: [],
      options: [
        { name: "Debug", value: LogLevel.Debug },
        { name: "Info", value: LogLevel.Info },
        { name: "Warn", value: LogLevel.Warn },
        { name: "Error", value: LogLevel.Error },
      ],
      fallback: () => ({ name: "Info", value: LogLevel.Info }),
      retrieve: () => config().logLevel,
      update: (logLevel) => change({ logLevel }),
    });

  page.space();

  page
    .heading("Appearance")
    .range({
      name: "Text Opacity",
      description: ["The opacity of the text rendered by Stats+."],
      format: (value) => `${Math.round(value * 100)}%`,
      min: TEXT_OPACITY_RANGE.min,
      max: TEXT_OPACITY_RANGE.max,
      retrieve: () => config().appearance.textOpacity,
      update: (textOpacity) => changeAppearance({ textOpacity }),
    })
    .select({
      name: "Bracket Style",
      description: ["Prefix and suffix characters of the text rendered by Stats+."],
      options: [
        { name: "None", value: BracketStyle.None },
        { name: "Square", value: BracketStyle.Square },
        { name: "Round", value: BracketStyle.Round },
        { name: "Curly", value: BracketStyle.Curly },
        { name: "Angle", value: BracketStyle.Angle },
      ],
      fallback: () => ({ name: config().appearance.bracketStyle, value: config().appearance.bracketStyle }),
      retrieve: () => config().appearance.bracketStyle,
      update: (bracketStyle) => changeAppearance({ bracketStyle }),
    })
    .range({
      name: "Spacing",
      description: ["A distance between a stat and a provider text."],
      format: (value) => `${toFixedFormatted(value, 1)} px`,
      min: SPACING_RANGE.min,
      max: SPACING_RANGE.max,
      retrieve: () => config().appearance.spacing,
      update: (spacing) => changeAppearance({ spacing }),
    })
    .toggle({
      name: "Show provider changes",
      description: ["Displays a changed value when the provider is updated."],
      retrieve: () => config().appearance.showProviderChanges,
      update: (showProviderChanges) => changeAppearance({ showProviderChanges }),
    });
}

function registerStatLoadout(page: ModConfigMenuPage, stat: ExtensionRef, name: string, services: MenuServices): void {
  const { configService, registry } = services;
  const entry = (): ReturnType<typeof getLoadoutEntry> => getLoadoutEntry(configService.getConfig(), stat);

  const conditionOptions = registry.getAvailableConditions(entry())
    .map((ref) => ({ ref, condition: registry.getCondition(ref) }))
    .filter(({ condition }) => condition !== undefined)
    .map(({ ref, condition }): MenuOption<ConditionRef> => ({ name: condition!.name, value: ref }));

  const providerOptions = registry.getProviders()
    .filter((provider) => provider.supportsStat(stat))
    .map((provider): MenuOption<ExtensionRef> => ({ name: provider.name, value: provider.ref }));

  // A stat whose only providers are the core ones has nothing to choose.
  if (providerOptions.every((option) => isCoreRef(option.value))) {
    return;
  }

  const providerByKey = new Map(providerOptions.map((option) => [refKey(option.value), option.value]));
  const fallbackProvider = (): MenuOption<ExtensionRef> => ({
    name: registry.getFallbackProvider().name,
    value: registry.getFallbackProvider().ref,
  });

  page
    .subheading(name)
    .select<ConditionRef>({
      name: "When",
      description: [registry.resolveCondition(entry()).description],
      options: conditionOptions,
      key: conditionKey,
      fallback: () => ({ name: registry.getFallbackCondition().name, value: registry.getFallbackCondition().ref }),
      retrieve: () => entry().condition,
      update: (condition) => configService.updateConfigAndReload((config) => {
        getLoadoutEntry(config, stat).condition = condition;
      }),
    })
    .select<ExtensionRef>({
      name: "Then",
      description: [registry.resolveProvider(entry().primaryProvider).description],
      options: providerOptions,
      key: refKey,
      fallback: fallbackProvider,
      retrieve: () => providerByKey.get(refKey(entry().primaryProvider)),
      update: (provider) => configService.updateConfigAndReload((config) => {
        getLoadoutEntry(config, stat).primaryProvider = provider;
      }),
    })
    .select<ExtensionRef>({
      name: "Else",
      description: [registry.resolveProvider(entry().secondaryProvider).description],
      options: providerOptions,
      key: refKey,
      fallback: fallbackProvider,
      condition: () => !isAlwaysCondition(entry().condition),
      retrieve: () => providerByKey.get(refKey(entry().secondaryProvider)),
      update: (provider) => configService.updateConfigAndReload((config) => {
        getLoadoutEntry(config, stat).secondaryProvider = provider;
      }),
    })
    .space();
}

function registerLoadout(page: ModConfigMenuPage, services: MenuServices): void {
  CORE_STATS.forEach((stat) => {
    const name = CORE_STAT_NAMES.get(stat);
    if (name === undefined) {
      throw new ErrorWithContext("Could not find a name of the stat.", { stat });
    }

    registerStatLoadout(page, stat, name, services);
  });
}

function registerCustomSetting(
  page: ModConfigMenuPage,
  provider: ProviderDefinition,
  setting: ProviderSetting,
  { configService }: MenuServices,
): void {
  const { definition } = setting;
  const common = {
    name: definition.name,
    description: [definition.description],
    retrieve: (): any => getSettingValue(configService, provider.ref, setting),
    update: (value: unknown): void => configService.updateConfigAndReload((config) => {
      const settings = ensureProviderSettings(config, provider.ref, provider.preferredColor);
      settings.custom[setting.key] = encodeSetting(setting, value);
    }),
  };

  if (definition.type === "TOGGLE") {
    page.toggle(common);
    return;
  }

  if (definition.type === "RANGE") {
    const { min, max } = definition as { min: number; max: number } & typeof definition;
    page.range({ ...common, min, max });
    return;
  }

  if (definition.type === "SELECT") {
    const { options } = definition as { options: MenuOption<unknown>[] } & typeof definition;
    page.select({ ...common, options, fallback: () => options[0]! });
    return;
  }

  throw new ErrorWithContext("Unknown MCM setting definition.", { setting, settingType: typeof setting });
}

function registerProviderSettings(page: ModConfigMenuPage, providers: ExtensionRef[], services: MenuServices): void {
  providers.forEach((ref) => {
    const provider = services.registry.getProvider(ref);
    if (provider === undefined) {
      logger.warn("Could not find provider for extension, skipping provider options registration.", {
        providerId: ref.id,
        addonId: ref.addon,
      });

      return;
    }

    if (isCoreRef(provider.ref)) {
      return;
    }

    page.subheading(provider.name);
    page.select({
      fallback: () => ({ name: "None", value: ProviderColor.None }),
      name: "Color",
      description: ["Color of the provider"],
      options: COLOR_OPTIONS,
      retrieve: () => getProviderColor(services.configService, provider),
      update: (color) => services.configService.updateConfigAndReload((config) => {
        ensureProviderSettings(config, provider.ref).color = color;
      }),
    });

    provider.getSettings().forEach((setting) => registerCustomSetting(page, provider, setting, services));
    page.space();
  });
}

function registerProviders(page: ModConfigMenuPage, services: MenuServices): void {
  page.heading("Currently In Use").space();
  registerProviderSettings(page, getProvidersInUse(services.configService.getConfig()), services);

  page.space();

  page.heading("All Providers").space();
  registerProviderSettings(page, services.registry.getProviders().map((provider) => provider.ref), services);
}

export const MENU_SECTIONS: MenuSection[] = [
  { name: "General", register: registerGeneral },
  { name: "Loadout", register: registerLoadout },
  { name: "Providers", register: registerProviders },
];
