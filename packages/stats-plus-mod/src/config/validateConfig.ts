import type { Unvalidated } from "~/util/Unvalidated";
import type { LogLevel } from "~/Logger";
import type {
  AppearanceConfig, Config, LoadoutEntry, ProviderSettingsEntry, ProviderStateEntry,
} from "~/config/Config";
import type { ConditionRef, ExtensionRef } from "~/extension/refs";
import {
  BRACKET_STYLES, DEFAULT_CONFIG, LATEST_CONFIG_VERSION, ProviderColor, SPACING_RANGE, TEXT_OPACITY_RANGE,
} from "~/config/Config";
import { ConditionType, standaloneCondition } from "~/extension/refs";
import { isExtensionRef } from "~/util/validation/isExtensionRef";
import { ALWAYS_CONDITION_ID, CORE_ADDON_ID, NULL_PROVIDER_ID } from "~/core/coreAddonConstants";
import { Logger } from "~/Logger";

const logger = Logger.for("ConfigValidation");

const FALLBACK_PROVIDER: ExtensionRef = { addon: CORE_ADDON_ID, id: NULL_PROVIDER_ID };
const fallbackCondition = (): ConditionRef => standaloneCondition(CORE_ADDON_ID, ALWAYS_CONDITION_ID);

function validateLogLevel(logLevel: unknown): LogLevel {
  if (Logger.AVAILABLE_LOG_LEVELS.includes(logLevel as LogLevel)) {
    return logLevel as LogLevel;
  }

  logger.warn(
    "Expected log level to be a valid enum value.",
    { logLevel, type: typeof logLevel, availableLogLevels: Logger.AVAILABLE_LOG_LEVELS },
  );

  return DEFAULT_CONFIG.logLevel;
}

function validateNumberInRange(
  name: string,
  value: unknown,
  { min, max }: { min: number; max: number },
  fallback: number,
): number {
  if (typeof value !== "number") {
    logger.warn(`Expected ${name} to be a number.`, { [name]: value, type: typeof value });
    return fallback;
  }

  if (value > max) {
    logger.warn(`Expected ${name} to be less than ${max}.`, { [name]: value });
    return fallback;
  }

  if (min > value) {
    logger.warn(`Expected ${name} to be greater than ${min}.`, { [name]: value });
    return fallback;
  }

  return value;
}

function validateAppearance(appearance: Unvalidated<AppearanceConfig>): AppearanceConfig {
  const defaults = DEFAULT_CONFIG.appearance;
  if (appearance === undefined) {
    return defaults;
  }

  const bracketStyle = appearance.bracketStyle as AppearanceConfig["bracketStyle"] | undefined;
  const validBracketStyle = bracketStyle !== undefined && BRACKET_STYLES.includes(bracketStyle);
  if (!validBracketStyle) {
    logger.warn(
      "Expected bracket style to be a valid enum value.",
      { bracketStyle, type: typeof bracketStyle, availableBracketStyles: BRACKET_STYLES },
    );
  }

  const showProviderChanges = (typeof appearance.showProviderChanges === "boolean");
  if (!showProviderChanges) {
    logger.warn(
      "Expected 'show provider changes' option to be a boolean value.",
      { showProviderChanges: appearance.showProviderChanges, type: typeof appearance.showProviderChanges },
    );
  }

  return {
    textOpacity: validateNumberInRange(
      "text opacity",
      appearance.textOpacity,
      TEXT_OPACITY_RANGE,
      defaults.textOpacity,
    ),
    bracketStyle: validBracketStyle ? bracketStyle : defaults.bracketStyle,
    spacing: validateNumberInRange("spacing", appearance.spacing, SPACING_RANGE, defaults.spacing),
    showProviderChanges: showProviderChanges
      ? appearance.showProviderChanges as boolean
      : defaults.showProviderChanges,
  };
}

function validateProviderRef(stat: ExtensionRef, name: string, provider: unknown): ExtensionRef {
  if (isExtensionRef(provider)) {
    return provider;
  }

  logger.warn(`Expected the ${name} provider to be an extension ref.`, { stat, provider, type: typeof provider });
  return FALLBACK_PROVIDER;
}

function validateCondition(stat: ExtensionRef, condition: any): ConditionRef {
  if (condition?.type === ConditionType.Standalone) {
    if (typeof condition?.ref?.id !== "string" || typeof condition?.ref?.addon !== "string") {
      logger.warn("Expected standalone condition's ref to be an extension ref", { stat, ref: condition?.ref });
      return fallbackCondition();
    }

    return condition as ConditionRef;
  }

  if (condition?.type === ConditionType.Companion) {
    if (typeof condition?.id !== "string" || !isExtensionRef(condition?.providerRef)) {
      logger.warn("Expected companion condition's id and providerRef to be valid", { stat, condition });
      return fallbackCondition();
    }

    return condition as ConditionRef;
  }

  logger.warn(
    "Expected the condition to be either a standalone or companion condition extension.",
    { stat, condition, conditionType: typeof condition },
  );

  return fallbackCondition();
}

function validateLoadoutEntry(entry: any): LoadoutEntry | undefined {
  if (typeof entry !== "object" || entry === null) {
    logger.warn("Expected loadout config entry to be an object.");
    return undefined;
  }

  if (!isExtensionRef(entry.stat)) {
    logger.warn("Expected stat extension to be an extension ref.");
    return undefined;
  }

  const { stat } = entry;
  return {
    stat,
    primaryProvider: validateProviderRef(stat, "primary", entry.primaryProvider),
    secondaryProvider: validateProviderRef(stat, "secondary", entry.secondaryProvider),
    condition: validateCondition(stat, entry.condition),
  };
}

function validateLoadout(loadout: unknown): LoadoutEntry[] {
  if (!Array.isArray(loadout)) {
    logger.warn("Expected loadout config to be an array.");
    return DEFAULT_CONFIG.loadout;
  }

  return loadout
    .map(validateLoadoutEntry)
    .filter((entry): entry is LoadoutEntry => entry !== undefined);
}

function validateProviderColor(color: unknown): ProviderColor {
  if (color !== undefined && Object.values(ProviderColor).includes(color as ProviderColor)) {
    return color as ProviderColor;
  }

  logger.warn("Invalid value of provider color.", { color, type: typeof color });
  return ProviderColor.None;
}

function validateProviderSettingsEntry(entry: any): ProviderSettingsEntry | undefined {
  if (entry === undefined) {
    logger.warn("Provider settings entry is undefined.");
    return undefined;
  }

  if (!isExtensionRef(entry.ref)) {
    logger.warn(
      "Expected ref of the provider settings to be a valid extension ref object.",
      { ref: entry.ref, type: typeof entry.ref },
    );

    return undefined;
  }

  const custom = entry.settings?.custom;
  if (typeof custom !== "object") {
    logger.warn("Expected custom provider settings to an object.", { customSettings: custom, type: typeof custom });
  }

  return {
    ref: entry.ref,
    settings: {
      color: validateProviderColor(entry.settings?.color),
      custom: (typeof custom === "object") ? custom : {},
    },
  };
}

function validateProviderSettings(providerSettings: any): Config["providerSettings"] {
  const settings = providerSettings?.settings;
  if (!Array.isArray(settings)) {
    logger.warn("Expected provider settings entry to be an array.", { settings, type: typeof settings });
    return { settings: DEFAULT_CONFIG.providerSettings.settings };
  }

  return {
    settings: settings
      .map(validateProviderSettingsEntry)
      .filter((entry): entry is ProviderSettingsEntry => entry !== undefined),
  };
}

function validateProviderStateEntry(entry: any): ProviderStateEntry | undefined {
  if (typeof entry !== "object") {
    logger.warn("Expected provider state entry to be an object.");
    return undefined;
  }

  if (!isExtensionRef(entry.ref)) {
    logger.warn("Expected entry ref to be a valid extension ref object.");
    return undefined;
  }

  if (entry.state === undefined || typeof entry.state !== "object" || Array.isArray(entry.state)) {
    logger.warn("Expected entry state to be an object.");
    return undefined;
  }

  return { ref: entry.ref, state: entry.state as Record<string, string> };
}

export function validateProviderState(providerState: any): Config["providerState"] {
  if (providerState === undefined || !Array.isArray(providerState.state)) {
    logger.warn("Expected provider state to be an array.");
    return { state: [] };
  }

  return {
    state: (providerState.state as unknown[])
      .map(validateProviderStateEntry)
      .filter((entry): entry is ProviderStateEntry => entry !== undefined),
  };
}

/** A version other than the latest resets the whole config; otherwise each bad field falls back alone (spec 6.2). */
export function validateConfig(config: Unvalidated<Config>): Config {
  if (config === undefined) {
    return DEFAULT_CONFIG;
  }

  if (config.configVersion !== LATEST_CONFIG_VERSION) {
    logger.warn(
      "Expected config version to equal the latest one, overriding given config with the default one.",
      { configVersion: config.configVersion, latestConfigVersion: LATEST_CONFIG_VERSION },
    );

    return DEFAULT_CONFIG;
  }

  return {
    configVersion: config.configVersion,
    logLevel: validateLogLevel(config.logLevel),
    appearance: validateAppearance(config.appearance),
    loadout: validateLoadout(config.loadout),
    providerSettings: validateProviderSettings(config.providerSettings),
    providerState: validateProviderState(config.providerState),
  };
}
