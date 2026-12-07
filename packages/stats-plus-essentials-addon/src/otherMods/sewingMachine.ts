import { EntityType, FamiliarVariant } from "isaac-typescript-definitions";

// Sewing Machine sewn_api.lua:34
interface SewnApi {
  IsUltra?(fData: unknown): boolean;
}

/**
 * Sewing Machine's Ultra Paschal Candle queues a real tears-up job per FIRE_DELAY call (paschal_candle.lua:99-107); replays every update drove MaxFireDelay below zero.
 */
// shortcut: only mods seen to act per call are named; another such mod shows a wrong cap until it gets its own file in otherMods/.
export function ownsUltraPaschalCandle(player: EntityPlayer): boolean {
  // the global is absent without Sewing Machine
  const sewn = (globalThis as { Sewn_API?: SewnApi }).Sewn_API;
  if (sewn?.IsUltra === undefined) {
    return false;
  }

  const hash = GetPtrHash(player);
  // eslint-disable-next-line no-restricted-syntax
  for (const entity of Isaac.FindByType(EntityType.FAMILIAR, FamiliarVariant.PASCHAL_CANDLE)) {
    const familiar = entity.ToFamiliar();
    const data = familiar?.GetData() as { Sewn_Init?: unknown } | undefined;
    if (familiar !== undefined && GetPtrHash(familiar.Player) === hash
      && data?.Sewn_Init !== undefined && sewn.IsUltra(data)) {
      return true;
    }
  }
  return false;
}
