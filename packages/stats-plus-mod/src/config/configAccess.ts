import type { ExtensionRef } from "~/extension/refs";
import type { Config, LoadoutEntry, ProviderSettings } from "~/config/Config";
import { ProviderColor } from "~/config/Config";
import {
  copyConditionRef, copyRef, isAlwaysCondition, refKey, refsEqual,
} from "~/extension/refs";
import { uniqueBy } from "~/util/uniqueBy";
import { ErrorWithContext } from "~/errors/ErrorWithContext";

/** A deep copy in the saved shape, with one entry per stat/provider (the last duplicate wins, at the first's place). */
export function normalizeConfig(config: Config): Config {
  return {
    configVersion: config.configVersion,
    logLevel: config.logLevel,
    appearance: {
      textOpacity: config.appearance.textOpacity,
      bracketStyle: config.appearance.bracketStyle,
      spacing: config.appearance.spacing,
      showProviderChanges: config.appearance.showProviderChanges,
    },
    loadout: uniqueBy(config.loadout, (entry) => refKey(entry.stat)).map((entry) => ({
      stat: copyRef(entry.stat),
      primaryProvider: copyRef(entry.primaryProvider),
      secondaryProvider: copyRef(entry.secondaryProvider),
      condition: copyConditionRef(entry.condition),
    })),
    providerSettings: {
      settings: uniqueBy(config.providerSettings.settings, (entry) => refKey(entry.ref)).map((entry) => ({
        ref: copyRef(entry.ref),
        settings: { custom: { ...entry.settings.custom }, color: entry.settings.color },
      })),
    },
    providerState: {
      state: uniqueBy(config.providerState.state, (entry) => refKey(entry.ref)).map((entry) => ({
        ref: copyRef(entry.ref),
        state: { ...entry.state },
      })),
    },
  };
}

export function getLoadoutEntry(config: Config, stat: ExtensionRef): LoadoutEntry {
  const entry = config.loadout.find((candidate) => refsEqual(candidate.stat, stat));
  // Known bug: a saved loadout missing a stat throws here on every reload.
  if (entry === undefined) {
    throw new ErrorWithContext("Could not find entry for the given stat.", {
      addonId: stat.addon,
      statId: stat.id,
    });
  }

  return entry;
}

/** Primary providers, plus secondary ones unless the condition is Always; each once. */
export function getProvidersInUse(config: Config): ExtensionRef[] {
  const providers = config.loadout.flatMap((entry) => (
    isAlwaysCondition(entry.condition)
      ? [entry.primaryProvider]
      : [entry.primaryProvider, entry.secondaryProvider]
  ));

  return uniqueBy(providers, refKey);
}

export function findProviderSettings(config: Config, provider: ExtensionRef): ProviderSettings | undefined {
  return config.providerSettings.settings.find((entry) => refsEqual(entry.ref, provider))?.settings;
}

/** Stored settings of the provider, created with `color` when there are none yet. */
export function ensureProviderSettings(
  config: Config,
  provider: ExtensionRef,
  color: ProviderColor = ProviderColor.None,
): ProviderSettings {
  const existing = findProviderSettings(config, provider);
  if (existing !== undefined) {
    return existing;
  }

  const settings: ProviderSettings = { custom: {}, color };
  config.providerSettings.settings.push({ ref: copyRef(provider), settings });
  return settings;
}

export function getProviderState(config: Config, provider: ExtensionRef, key: string): string | undefined {
  return config.providerState.state.find((entry) => refsEqual(entry.ref, provider))?.state[key];
}

export function setProviderState(config: Config, provider: ExtensionRef, key: string, value: string): void {
  const entry = config.providerState.state.find((candidate) => refsEqual(candidate.ref, provider));
  if (entry !== undefined) {
    entry.state[key] = value;
    return;
  }

  config.providerState.state.push({ ref: copyRef(provider), state: { [key]: value } });
}
