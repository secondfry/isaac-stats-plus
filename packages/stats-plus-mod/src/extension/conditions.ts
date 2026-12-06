import type * as StatsPlusAPI from "@isaac-stats-plus/api";
import type { ConditionRef } from "~/extension/refs";
import type { ProviderInstance } from "~/extension/ProviderInstance";
import type { ModCallbackService } from "~/ModCallbackService";
import { ModCallback } from "isaac-typescript-definitions";
import { ConditionType, refsEqual } from "~/extension/refs";
import { Logger } from "~/Logger";

/** A registered condition, standalone or companion (spec 2). */
export interface ConditionDefinition {
  ref: ConditionRef;
  name: string;
  description: string;
  mount(
    providers: ProviderInstance[],
    context: StatsPlusAPI.ConditionContext,
  ): StatsPlusAPI.CleanupFunction | undefined;
}

const logger = Logger.for("Conditions");

export function createStandaloneCondition(
  addonId: string,
  condition: StatsPlusAPI.StandaloneConditionDefinition,
): ConditionDefinition {
  return {
    ref: { type: ConditionType.Standalone, ref: { addon: addonId, id: condition.id } },
    name: condition.name,
    description: condition.description,
    mount: (_providers, context) => {
      try {
        return condition.mount(context);
      } catch (e) {
        logger.error("Error during standalone condition mount", e, { addonId, conditionId: condition.id });
        return undefined;
      }
    },
  };
}

/** Mirrors the owning provider instance's flag on every update (spec 8.4). */
export function createCompanionCondition(
  ref: ConditionRef & { type: ConditionType.Companion },
  condition: StatsPlusAPI.CompanionConditionDefinition,
  modCallbacks: ModCallbackService,
): ConditionDefinition {
  return {
    ref,
    name: condition.name,
    description: condition.description,
    mount: (providers, context) => {
      const owner = providers.find((provider) => refsEqual(provider.definition.ref, ref.providerRef));
      if (owner === undefined) {
        throw new Error("No matching provider instance handle found for the given companion condition.");
      }

      const listener = (): void => context.setActive(owner.isCompanionConditionActive(condition.id));
      modCallbacks.addCallback(ModCallback.POST_UPDATE, listener);
      return () => modCallbacks.removeCallback(ModCallback.POST_UPDATE, listener);
    },
  };
}
