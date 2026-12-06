import type { Config } from "~/config/Config";
import type { Unvalidated } from "~/util/Unvalidated";
import {
  D8_MULTIPLIER_PROVIDER_ID,
  DAMAGE_MULTIPLIER_PROVIDER_ID,
  ESSENTIALS_ADDON_ID,
  MAP_BUTTON_HELD_CONDITION_ID,
  TEAR_CAP_PROVIDER_ID,
} from "@isaac-stats-plus/essentials-addon";
import {
  BracketStyle, DEFAULT_CONFIG, LATEST_CONFIG_VERSION, ProviderColor,
} from "~/config/Config";
import { ConditionType } from "~/extension/refs";
import { tears } from "~/core/stats";
import { CORE_ADDON_ID, NULL_PROVIDER_ID } from "~/core/coreAddonConstants";
import { isVersionGreaterThan } from "~/util/isVersionGreaterThan";
import { LogLevel, Logger } from "~/Logger";

type RawConfig = Record<keyof never, any> | undefined;

interface ConfigMigration {
  name: string;
  version: string;
  shouldExecute(config: RawConfig): boolean;
  execute(config: RawConfig): RawConfig;
}

const logger = Logger.for("ConfigMigrations");

// Known bug: every segment must be >=, so 2.1.2 is not newer than 2.0.5 and a 2.0.x config skips the 2.1.x migrations.
function isOlderVersion(config: RawConfig, version: string): boolean {
  return typeof config?.configVersion === "string" && isVersionGreaterThan(version, config.configVersion);
}

function migrateLegacyTextOpacity(legacyTextOpacity: unknown): number {
  if (typeof legacyTextOpacity !== "number") {
    logger.warn("Expected legacy text opacity to be a number.", { legacyTextOpacity, type: typeof legacyTextOpacity });
    return DEFAULT_CONFIG.appearance.textOpacity;
  }

  if (legacyTextOpacity < 0 || legacyTextOpacity > 100) {
    const defaultValue = DEFAULT_CONFIG.appearance.textOpacity;
    logger.warn(
      "Expected legacy text to be between 0 and 100, overriding with the default value.",
      { legacyTextOpacity, defaultValue },
    );

    return defaultValue;
  }

  return legacyTextOpacity / 100;
}

function migrateLegacyBracketStyle(legacyBracketStyle: unknown): BracketStyle {
  if (legacyBracketStyle === "Round") return BracketStyle.Round;
  if (legacyBracketStyle === "Square") return BracketStyle.Square;
  if (legacyBracketStyle === "None") return BracketStyle.None;

  const defaultValue = DEFAULT_CONFIG.appearance.bracketStyle;
  logger.warn(
    "Expected legacy bracket style to be either 'Round', 'Square' or 'None', overriding with the default value.",
    { legacyBracketStyle, defaultValue },
  );

  return defaultValue;
}

function isDefaultLegacyTearsEntry(item: any): boolean {
  return (
    typeof item === "object"
    && item !== null
    && item.stat?.addon === tears.addon
    && item.stat?.id === tears.id
    && item.primaryProvider?.addon === ESSENTIALS_ADDON_ID
    && item.primaryProvider?.id === D8_MULTIPLIER_PROVIDER_ID
    && item.secondaryProvider?.addon === CORE_ADDON_ID
    && item.secondaryProvider?.id === NULL_PROVIDER_ID
    && item.condition?.type === ConditionType.Standalone
    && item.condition?.ref?.addon === ESSENTIALS_ADDON_ID
    && item.condition?.ref?.id === MAP_BUTTON_HELD_CONDITION_ID
  );
}

/** In order; each is picked against the stored document, not re-checked after earlier steps. */
const MIGRATIONS: ConfigMigration[] = [
  {
    name: "LegacyConfigMigration",
    version: "2.0.0",
    shouldExecute: (config) => config?.configVersion === undefined,
    execute: (config) => ({
      configVersion: "2.0.0",
      appearance: {
        textOpacity: migrateLegacyTextOpacity(config?.opacity),
        bracketStyle: migrateLegacyBracketStyle(config?.brackets),
        spacing: DEFAULT_CONFIG.appearance.spacing,
      },
      loadout: DEFAULT_CONFIG.loadout,
      providerSettings: {
        settings: [
          {
            ref: { addon: ESSENTIALS_ADDON_ID, id: DAMAGE_MULTIPLIER_PROVIDER_ID },
            // Known bug: a boolean, which the toggle decoder reads as false.
            settings: { custom: { trackD8: true }, color: ProviderColor.None },
          },
        ],
      },
    }),
  },
  {
    // https://github.com/aleksander-ciesielski/isaac-stats-plus/issues/4
    name: "DisableShaderFixConfigMigration",
    version: "2.0.5",
    shouldExecute: (config) => isOlderVersion(config, "2.0.5"),
    execute: (config) => ({
      ...config,
      configVersion: "2.0.5",
      appearance: { ...config?.appearance ?? {}, useShaderColorFix: false },
    }),
  },
  {
    name: "DeleteShaderFixConfigMigration",
    version: "2.1.0",
    shouldExecute: (config) => isOlderVersion(config, "2.1.0"),
    execute: (config) => ({
      ...config,
      configVersion: "2.1.0",
      appearance: { ...config?.appearance ?? {}, useShaderColorFix: undefined },
    }),
  },
  {
    name: "EnableTearCapProviderConfigMigration",
    version: "2.1.1",
    shouldExecute: (config) => Array.isArray(config?.loadout) && isOlderVersion(config, "2.1.1"),
    execute: (config) => ({
      ...config,
      configVersion: "2.1.1",
      loadout: (config!.loadout as unknown[]).map((item) => (
        isDefaultLegacyTearsEntry(item)
          ? {
            stat: { addon: tears.addon, id: tears.id },
            primaryProvider: { addon: ESSENTIALS_ADDON_ID, id: D8_MULTIPLIER_PROVIDER_ID },
            secondaryProvider: { addon: ESSENTIALS_ADDON_ID, id: TEAR_CAP_PROVIDER_ID },
            condition: {
              type: ConditionType.Standalone,
              ref: { addon: ESSENTIALS_ADDON_ID, id: MAP_BUTTON_HELD_CONDITION_ID },
            },
          }
          : item
      )),
    }),
  },
  {
    name: "AddLogLevelConfigMigration",
    version: LATEST_CONFIG_VERSION,
    shouldExecute: (config) => isOlderVersion(config, LATEST_CONFIG_VERSION),
    execute: (config) => ({
      ...config,
      configVersion: LATEST_CONFIG_VERSION,
      logLevel: LogLevel.Info,
    }),
  },
];

export function migrateConfig(config: Unvalidated<Config>): Unvalidated<Config> {
  if (config === undefined) {
    return DEFAULT_CONFIG;
  }

  const pending = MIGRATIONS.filter((migration) => migration.shouldExecute(config));

  try {
    return pending.reduce<RawConfig>((current, migration) => {
      const currentVersion = (typeof current?.configVersion === "string") ? current.configVersion : "?";
      logger.info(`Executing config migration "${migration.name}" (${currentVersion} -> ${migration.version})...`);

      const migrated = migration.execute(current);
      logger.info(`Migration "${migration.name}" finished successfully.`);

      return migrated;
    }, config) as Unvalidated<Config>;
  } catch (e: any) {
    logger.warn("Config migration failed, overriding config with the default one.", e);
    return DEFAULT_CONFIG;
  }
}
