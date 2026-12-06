import {
  D8_MULTIPLIER_PROVIDER_ID, ESSENTIALS_ADDON_ID, MAP_BUTTON_HELD_CONDITION_ID, TEAR_CAP_PROVIDER_ID,
} from "@isaac-stats-plus/essentials-addon";
import { migrateConfig } from "~/config/migrations";
import { BracketStyle, DEFAULT_CONFIG } from "~/config/Config";
import { CORE_ADDON_ID, NULL_PROVIDER_ID } from "~/core/coreAddonConstants";
import { tears } from "~/core/stats";
import { LogLevel } from "~/Logger";

const mapHeld = { type: "STANDALONE", ref: { addon: ESSENTIALS_ADDON_ID, id: MAP_BUTTON_HELD_CONDITION_ID } };
const oldTearsEntry = {
  stat: { addon: tears.addon, id: tears.id },
  primaryProvider: { addon: ESSENTIALS_ADDON_ID, id: D8_MULTIPLIER_PROVIDER_ID },
  secondaryProvider: { addon: CORE_ADDON_ID, id: NULL_PROVIDER_ID },
  condition: mapHeld,
};

describe("migrateConfig", () => {
  it("migrates a legacy document to 2.0.0 only.", () => {
    const migrated = migrateConfig({ opacity: 50, brackets: "Round" } as any) as any;

    expect(migrated.configVersion).toBe("2.0.0");
    expect(migrated.appearance.textOpacity).toBe(0.5);
    expect(migrated.appearance.bracketStyle).toBe(BracketStyle.Round);
    expect(migrated.providerSettings.settings[0].settings.custom.trackD8).toBe(true);
  });

  it("runs every later migration on a 2.0.0 document.", () => {
    const migrated = migrateConfig({
      configVersion: "2.0.0",
      appearance: { textOpacity: 0.4 },
      loadout: [oldTearsEntry],
    } as any) as any;

    expect(migrated.configVersion).toBe("2.1.2");
    expect(migrated.logLevel).toBe(LogLevel.Info);
    expect(migrated.appearance.useShaderColorFix).toBeUndefined();
    expect(migrated.loadout[0].secondaryProvider).toEqual({ addon: ESSENTIALS_ADDON_ID, id: TEAR_CAP_PROVIDER_ID });
  });

  it("runs no migration on a 2.0.5 document (known bug).", () => {
    const document = { configVersion: "2.0.5", loadout: [oldTearsEntry] };

    expect(migrateConfig(document as any)).toEqual(document);
  });

  it("leaves a 2.1.2 document unchanged.", () => {
    const document = { configVersion: "2.1.2", logLevel: LogLevel.Warn };

    expect(migrateConfig(document as any)).toEqual(document);
  });

  it("returns the default config when a migration throws.", () => {
    const document = {
      get opacity(): number {
        throw new Error("boom");
      },
    };

    expect(migrateConfig(document as any)).toBe(DEFAULT_CONFIG);
  });
});
