import type { ConditionDefinition } from "~/extension/conditions";
import type { CompanionConditionRef, ConditionRef, ExtensionRef } from "~/extension/refs";
import type { LoadoutEntry } from "~/config/Config";
import type { RegisteredMiddleware } from "~/extension/middleware";
import type { ProviderDefinition } from "~/extension/ProviderDefinition";
import type { ModCallbackService } from "~/ModCallbackService";
import { createCompanionCondition } from "~/extension/conditions";
import { Computable, computableKey } from "~/extension/middleware";
import {
  ConditionType, conditionKey, refKey, standaloneCondition,
} from "~/extension/refs";
import { uniqueBy } from "~/util/uniqueBy";
import { ErrorWithContext } from "~/errors/ErrorWithContext";
import { ALWAYS_CONDITION_ID, CORE_ADDON_ID, NULL_PROVIDER_ID } from "~/core/coreAddonConstants";

const FALLBACK_PROVIDER: ExtensionRef = { addon: CORE_ADDON_ID, id: NULL_PROVIDER_ID };
const FALLBACK_CONDITION = standaloneCondition(CORE_ADDON_ID, ALWAYS_CONDITION_ID);

/** Every provider, condition and middleware registered through the addon API, in registration order. */
export class ExtensionRegistry {
  private readonly providers = new Map<string, ProviderDefinition>();
  private readonly conditions = new Map<string, ConditionDefinition>();
  private readonly computables = new Map<string, Computable>();

  public constructor(private readonly modCallbacks: ModCallbackService) {}

  public registerMiddleware(entry: RegisteredMiddleware): void {
    const { target } = entry.middleware;
    const key = computableKey(target.provider, target.computable);
    const computable = this.computables.get(key) ?? new Computable();
    this.computables.set(key, computable);

    if (computable.has(entry.ref)) {
      throw new ErrorWithContext("Middleware already registered.", { addon: entry.ref.addon, id: entry.ref.id });
    }

    computable.register(entry);
  }

  public registerProvider(provider: ProviderDefinition): void {
    const key = refKey(provider.ref);
    if (this.providers.has(key)) {
      throw new ErrorWithContext("Provider already registered.", { addon: provider.ref.addon, id: provider.ref.id });
    }

    this.providers.set(key, provider);

    provider.getCompanionConditions().forEach(([, condition]) => {
      const ref: CompanionConditionRef = { type: ConditionType.Companion, providerRef: provider.ref, id: condition.id };
      this.conditions.set(conditionKey(ref), createCompanionCondition(ref, condition, this.modCallbacks));
    });
  }

  public registerStandaloneCondition(condition: ConditionDefinition): void {
    const key = conditionKey(condition.ref);
    if (this.conditions.has(key)) {
      const { ref } = condition.ref as { ref: ExtensionRef };
      throw new ErrorWithContext("Condition already registered.", { addon: ref.addon, id: ref.id });
    }

    this.conditions.set(key, condition);
  }

  /** The chain at this moment; middleware registered later applies from the next mount. */
  public getComputable(provider: ExtensionRef, computable: string): Computable {
    return this.computables.get(computableKey(provider, computable)) ?? new Computable();
  }

  public getProviders(): ProviderDefinition[] {
    return Array.from(this.providers.values());
  }

  public getProvider(ref: ExtensionRef): ProviderDefinition | undefined {
    return this.providers.get(refKey(ref));
  }

  public getCondition(ref: ConditionRef): ConditionDefinition | undefined {
    return this.conditions.get(conditionKey(ref));
  }

  /** Standalone conditions plus the companions of the entry's primary and secondary providers. */
  public getAvailableConditions(entry: LoadoutEntry): ConditionRef[] {
    const standalone = Array.from(this.conditions.values())
      .map((condition) => condition.ref)
      .filter((ref) => ref.type === ConditionType.Standalone);

    return [...standalone, ...this.getAvailableCompanionConditions(entry)];
  }

  public resolveProvider(ref: ExtensionRef): ProviderDefinition {
    return this.getProvider(ref) ?? this.getFallbackProvider();
  }

  /** Unknown conditions, and companions of providers outside the entry, fall back to Always. */
  public resolveCondition(entry: LoadoutEntry): ConditionDefinition {
    const { condition } = entry;
    const companionKeys = this.getAvailableCompanionConditions(entry).map(conditionKey);
    if (condition.type === ConditionType.Companion && !companionKeys.includes(conditionKey(condition))) {
      return this.getFallbackCondition();
    }

    return this.getCondition(condition) ?? this.getFallbackCondition();
  }

  public getFallbackProvider(): ProviderDefinition {
    const provider = this.getProvider(FALLBACK_PROVIDER);
    if (provider === undefined) {
      throw new Error("Could not find the built-in fallback provider definition.");
    }

    return provider;
  }

  public getFallbackCondition(): ConditionDefinition {
    const condition = this.getCondition(FALLBACK_CONDITION);
    if (condition === undefined) {
      throw new Error("Could not find the built-in fallback condition definition.");
    }

    return condition;
  }

  private getAvailableCompanionConditions(entry: LoadoutEntry): CompanionConditionRef[] {
    const companionsOf = (providerRef: ExtensionRef): CompanionConditionRef[] => (
      this.getProvider(providerRef)?.getCompanionConditions() ?? []
    ).map(([, condition]) => ({ type: ConditionType.Companion, providerRef, id: condition.id }));

    return uniqueBy(
      [...companionsOf(entry.primaryProvider), ...companionsOf(entry.secondaryProvider)],
      conditionKey,
    );
  }
}
