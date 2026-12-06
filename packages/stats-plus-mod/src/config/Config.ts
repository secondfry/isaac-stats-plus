import type { ConditionRef, ExtensionRef } from "~/extension/refs";
import {
  D8_MULTIPLIER_PROVIDER_ID,
  DAMAGE_MULTIPLIER_PROVIDER_ID,
  ESSENTIALS_ADDON_ID,
  MAP_BUTTON_HELD_CONDITION_ID,
  TEAR_CAP_PROVIDER_ID,
} from "@isaac-stats-plus/essentials-addon";
import { standaloneCondition } from "~/extension/refs";
import {
  damage, luck, range, shotSpeed, speed, tears,
} from "~/core/stats";
import { ALWAYS_CONDITION_ID, CORE_ADDON_ID, NULL_PROVIDER_ID } from "~/core/coreAddonConstants";
import { LogLevel } from "~/Logger";

export enum BracketStyle {
  Round = "round",
  Square = "square",
  Curly = "curly",
  Angle = "angle",
  None = "none",
}

export enum ProviderColor {
  None = "none",
  Grey = "grey",
  Red = "red",
  Green = "green",
  Blue = "blue",
  Orange = "orange",
  Magenta = "magenta",
  Cyan = "cyan",
}

export type EncodedSettingValue = string | number;

export interface AppearanceConfig {
  textOpacity: number;
  bracketStyle: BracketStyle;
  spacing: number;
  showProviderChanges: boolean;
}

export interface LoadoutEntry {
  stat: ExtensionRef;
  primaryProvider: ExtensionRef;
  secondaryProvider: ExtensionRef;
  condition: ConditionRef;
}

export interface ProviderSettings {
  custom: Record<keyof never, EncodedSettingValue>;
  color: ProviderColor;
}

export interface ProviderSettingsEntry {
  ref: ExtensionRef;
  settings: ProviderSettings;
}

export interface ProviderStateEntry {
  ref: ExtensionRef;
  state: Record<string, string>;
}

/** The saved document (spec 6.1); held in memory in this same shape. */
export interface Config {
  configVersion: string;
  logLevel: LogLevel;
  appearance: AppearanceConfig;
  loadout: LoadoutEntry[];
  providerSettings: { settings: ProviderSettingsEntry[] };
  providerState: { state: ProviderStateEntry[] };
}

export const LATEST_CONFIG_VERSION = "2.1.2";

export const TEXT_OPACITY_RANGE = { min: 0.1, max: 0.6 } as const;
export const SPACING_RANGE = { min: 0, max: 10 } as const;

export const BRACKET_STYLES: readonly BracketStyle[] = [
  BracketStyle.None,
  BracketStyle.Square,
  BracketStyle.Round,
  BracketStyle.Curly,
  BracketStyle.Angle,
];

const essentials = (id: string): ExtensionRef => ({ addon: ESSENTIALS_ADDON_ID, id });
const core = (id: string): ExtensionRef => ({ addon: CORE_ADDON_ID, id });
const mapHeld = standaloneCondition(ESSENTIALS_ADDON_ID, MAP_BUTTON_HELD_CONDITION_ID);
const always = standaloneCondition(CORE_ADDON_ID, ALWAYS_CONDITION_ID);
const entry = (
  stat: ExtensionRef,
  primaryProvider: ExtensionRef,
  secondaryProvider: ExtensionRef,
  condition: ConditionRef,
): LoadoutEntry => ({
  stat, primaryProvider, secondaryProvider, condition,
});

export const DEFAULT_CONFIG: Config = {
  configVersion: LATEST_CONFIG_VERSION,
  logLevel: LogLevel.Info,
  appearance: {
    textOpacity: 0.4,
    bracketStyle: BracketStyle.None,
    spacing: 5,
    showProviderChanges: true,
  },
  loadout: [
    entry(speed, essentials(D8_MULTIPLIER_PROVIDER_ID), core(NULL_PROVIDER_ID), mapHeld),
    entry(tears, essentials(D8_MULTIPLIER_PROVIDER_ID), essentials(TEAR_CAP_PROVIDER_ID), mapHeld),
    entry(damage, essentials(D8_MULTIPLIER_PROVIDER_ID), essentials(DAMAGE_MULTIPLIER_PROVIDER_ID), mapHeld),
    entry(range, essentials(D8_MULTIPLIER_PROVIDER_ID), core(NULL_PROVIDER_ID), mapHeld),
    entry(shotSpeed, core(NULL_PROVIDER_ID), core(NULL_PROVIDER_ID), always),
    entry(luck, core(NULL_PROVIDER_ID), core(NULL_PROVIDER_ID), always),
  ],
  providerSettings: { settings: [] },
  providerState: { state: [] },
};
