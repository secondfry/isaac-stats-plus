import type * as StatsPlusAPI from "@isaac-stats-plus/api";
import { ALWAYS_CONDITION_ID, CORE_ADDON_ID } from "~/core/coreAddonConstants";

export type ExtensionRef = StatsPlusAPI.ExtensionRef;

export enum ConditionType {
  Standalone = "STANDALONE",
  Companion = "COMPANION",
}

export interface StandaloneConditionRef {
  type: ConditionType.Standalone;
  ref: ExtensionRef;
}

export interface CompanionConditionRef {
  type: ConditionType.Companion;
  providerRef: ExtensionRef;
  id: string;
}

/** A loadout entry's condition, in the same shape as it is saved. */
export type ConditionRef =
  | StandaloneConditionRef
  | CompanionConditionRef;

/** Value identity of an extension ref (refs are compared by value, never by object). */
export function refKey(ref: ExtensionRef): string {
  return `${ref.addon}:${ref.id}`;
}

export function refsEqual(first: ExtensionRef, second: ExtensionRef): boolean {
  return first.addon === second.addon && first.id === second.id;
}

export function conditionKey(condition: ConditionRef): string {
  return (condition.type === ConditionType.Standalone)
    ? `standalone:${refKey(condition.ref)}`
    : `companion:${refKey(condition.providerRef)}:${condition.id}`;
}

export function copyRef(ref: ExtensionRef): ExtensionRef {
  return { addon: ref.addon, id: ref.id };
}

export function copyConditionRef(condition: ConditionRef): ConditionRef {
  return (condition.type === ConditionType.Standalone)
    ? { type: ConditionType.Standalone, ref: copyRef(condition.ref) }
    : { type: ConditionType.Companion, providerRef: copyRef(condition.providerRef), id: condition.id };
}

export function standaloneCondition(addon: string, id: string): StandaloneConditionRef {
  return { type: ConditionType.Standalone, ref: { addon, id } };
}

export function isCoreRef(ref: ExtensionRef): boolean {
  return ref.addon === CORE_ADDON_ID;
}

export function isAlwaysCondition(condition: ConditionRef): boolean {
  return (
    condition.type === ConditionType.Standalone
    && condition.ref.addon === CORE_ADDON_ID
    && condition.ref.id === ALWAYS_CONDITION_ID
  );
}

/** Keeps the first position of each key and the last value, like a Map built from the entries. */
export function uniqueBy<T>(items: readonly T[], key: (item: T) => string): T[] {
  const byKey = new Map<string, T>();
  items.forEach((item) => byKey.set(key(item), item));
  return Array.from(byKey.values());
}
