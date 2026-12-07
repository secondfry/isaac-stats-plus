import { EntityType, FamiliarVariant } from "isaac-typescript-definitions";

/** Checked: its FIRE_DELAY callback only changes MaxFireDelay, apart from the Ultra Paschal Candle's queued tears-up below. Sewing Machine sewn_scripts/sewn_mod.lua:4 */
export const SEWING_MACHINE_MOD_NAME = "Sewing machine";

// Sewing Machine sewn_api.lua:34
interface SewnApi {
  IsUltra?(fData: unknown): boolean;
}

interface SewnCandleData {
  Sewn_Init?: unknown;
  Sewn_paschalCandle_currentFlame?: number;
  Sewn_paschalCandle_vanillaFlame?: number;
}

// unobserved: missing flames; the job would error at paschal_candle.lua:103, but UNKNOWN is shown rather than risk a wrong number.
function flameRaised(data: SewnCandleData): boolean {
  const current = data.Sewn_paschalCandle_currentFlame;
  const vanilla = data.Sewn_paschalCandle_vanillaFlame;
  return current === undefined || vanilla === undefined || current > vanilla;
}

// Ultra Paschal Candle queues a real tears-up for the next update on every FIRE_DELAY call (paschal_candle.lua:99-107); replays at every update drove MaxFireDelay below zero.
// the tears-up writes only while Sewn_paschalCandle_currentFlame > Sewn_paschalCandle_vanillaFlame when it runs (paschal_candle.lua:103); equal or lower flames left MaxFireDelay alone.
// unobserved: a hit's evaluation may read stale flames (vanillaFlame catches up at the next familiar update, paschal_candle.lua:76-87); the replays' queued tears-ups would then also apply, and the POST_UPDATE write check shows UNKNOWN.
export function ultraPaschalCandleWritesFireDelay(player: EntityPlayer): boolean {
  // the global is absent without Sewing Machine
  const sewn = (globalThis as { Sewn_API?: SewnApi }).Sewn_API;
  if (sewn?.IsUltra === undefined) {
    return false;
  }

  const hash = GetPtrHash(player);
  // eslint-disable-next-line no-restricted-syntax
  for (const entity of Isaac.FindByType(EntityType.FAMILIAR, FamiliarVariant.PASCHAL_CANDLE)) {
    const familiar = entity.ToFamiliar();
    const data = familiar?.GetData() as SewnCandleData | undefined;
    if (familiar !== undefined && GetPtrHash(familiar.Player) === hash
      && data?.Sewn_Init !== undefined && sewn.IsUltra(data) && flameRaised(data)) {
      return true;
    }
  }
  return false;
}
