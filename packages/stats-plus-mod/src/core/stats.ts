import type { ExtensionRef } from "~/extension/refs";
import { CORE_ADDON_ID } from "~/core/coreAddonConstants";

function coreStat(id: string): ExtensionRef {
  return { addon: CORE_ADDON_ID, id };
}

export const speed = coreStat("speed-stat");
export const tears = coreStat("tears-stat");
export const damage = coreStat("damage-stat");
export const range = coreStat("range-stat");
export const shotSpeed = coreStat("shot-speed-stat");
export const luck = coreStat("luck-stat");

/** The six core stats, in the order used everywhere (spec 2). */
export const CORE_STATS: readonly ExtensionRef[] = [speed, tears, damage, range, shotSpeed, luck];

export const CORE_STAT_NAMES = new Map<ExtensionRef, string>([
  [speed, "Speed"],
  [tears, "Tears"],
  [damage, "Damage"],
  [range, "Range"],
  [shotSpeed, "Shot Speed"],
  [luck, "Luck"],
]);
