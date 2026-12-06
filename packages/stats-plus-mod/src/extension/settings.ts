import type * as StatsPlusAPI from "@isaac-stats-plus/api";
import type { EncodedSettingValue } from "~/config/Config";
import { ErrorWithContext } from "~/errors/ErrorWithContext";

/** A provider's custom setting with the key it was declared under. */
export interface ProviderSetting {
  key: string;
  definition: StatsPlusAPI.Setting<unknown>;
}

type SelectDefinition = StatsPlusAPI.SelectSetting<StatsPlusAPI.SelectSettingAllowedValue>;

function asSelect(setting: ProviderSetting): SelectDefinition {
  return setting.definition as SelectDefinition;
}

/** The setting's value when nothing is stored: a select's `initial()` is an option index. */
export function getInitialSettingValue(setting: ProviderSetting): unknown {
  if (setting.definition.type !== "SELECT") {
    return setting.definition.initial();
  }

  const initialIndex = setting.definition.initial() as number;
  const option = asSelect(setting).options[initialIndex];
  if (option === undefined) {
    throw new ErrorWithContext("Could not obtain an initial select value by an index.", {
      initialIndex,
      initialIndexType: typeof initialIndex,
    });
  }

  return option.value;
}

/** Saved form: toggle as "true"/"false", range as the number, select as the option index. */
export function encodeSetting(setting: ProviderSetting, value: unknown): EncodedSettingValue {
  if (setting.definition.type === "TOGGLE") {
    return (value as boolean).toString();
  }

  if (setting.definition.type === "RANGE") {
    return value as number;
  }

  const index = asSelect(setting).options.findIndex((option) => option.value === value);
  if (index === -1) {
    throw new ErrorWithContext("Could not find a select option matching the given value.", {
      settingName: setting.definition.name,
      settingKey: setting.key,
    });
  }

  return index;
}

export function decodeSetting(setting: ProviderSetting, encoded: EncodedSettingValue): unknown {
  if (setting.definition.type === "TOGGLE") {
    return encoded === "true";
  }

  if (setting.definition.type === "RANGE") {
    return encoded;
  }

  // Known bug 10: a stored index beyond the options crashes here.
  return asSelect(setting).options[encoded as number]!.value;
}
