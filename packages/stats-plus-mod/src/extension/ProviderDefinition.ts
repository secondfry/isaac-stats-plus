import type * as StatsPlusAPI from "@isaac-stats-plus/api";
import type { ExtensionRef } from "~/extension/refs";
import type { ProviderSetting } from "~/extension/settings";
import { ProviderColor } from "~/config/Config";
import { refKey } from "~/extension/refs";

type AnyProvider = StatsPlusAPI.Provider<any, any, any, any, any>;

const COLORS_FROM_API: Record<StatsPlusAPI.ProviderColor, ProviderColor> = {
  NONE: ProviderColor.None,
  GREY: ProviderColor.Grey,
  RED: ProviderColor.Red,
  GREEN: ProviderColor.Green,
  BLUE: ProviderColor.Blue,
  ORANGE: ProviderColor.Orange,
  MAGENTA: ProviderColor.Magenta,
  CYAN: ProviderColor.Cyan,
};

export function toAPIColor(color: ProviderColor): StatsPlusAPI.ProviderColor {
  const entry = Object.entries(COLORS_FROM_API).find(([, value]) => value === color);
  return (entry?.[0] ?? "NONE") as StatsPlusAPI.ProviderColor;
}

/** A registered provider: the addon's validated definition plus its identity. */
export class ProviderDefinition {
  public readonly ref: ExtensionRef;
  public readonly preferredColor: ProviderColor;

  private readonly targets: Set<string> | undefined;

  public constructor(
    addonId: string,
    public readonly provider: AnyProvider,
  ) {
    this.ref = { addon: addonId, id: provider.id };
    this.preferredColor = (provider.color === undefined) ? ProviderColor.None : COLORS_FROM_API[provider.color];
    this.targets = (provider.targets === undefined) ? undefined : new Set(provider.targets.map(refKey));
  }

  public get name(): string {
    return this.provider.name;
  }

  public get description(): string {
    return this.provider.description;
  }

  /** No targets means every stat. */
  public supportsStat(stat: ExtensionRef): boolean {
    return this.targets === undefined || this.targets.has(refKey(stat));
  }

  public getSettings(): ProviderSetting[] {
    return Object.entries(this.provider.settings ?? {})
      .map(([key, definition]) => ({ key: key as string, definition: definition as StatsPlusAPI.Setting<unknown> }));
  }

  /** Companion conditions keyed as the provider declared them. */
  public getCompanionConditions(): [string, StatsPlusAPI.CompanionConditionDefinition][] {
    return Object.entries<StatsPlusAPI.CompanionConditionDefinition>(this.provider.conditions ?? {});
  }
}
