import type { Config, LoadoutEntry, ProviderSettingsEntry } from "~/config/Config";
import type { ConditionRef } from "~/extension/refs";
import { DEFAULT_CONFIG, ProviderColor } from "~/config/Config";
import { getProvidersInUse, normalizeConfig } from "~/config/configAccess";
import { ConditionType } from "~/extension/refs";

const stat = (id: string): { addon: string; id: string } => ({ addon: "core", id });
const provider = (id: string): { addon: string; id: string } => ({ addon: "addon", id });
const always = { type: ConditionType.Standalone, ref: { addon: "stats-plus-core", id: "always-condition" } } as const;
const other = { type: ConditionType.Standalone, ref: { addon: "addon", id: "held" } } as const;

function entry(statId: string, primary: string, secondary: string, condition: ConditionRef = other): LoadoutEntry {
  return {
    stat: stat(statId),
    primaryProvider: provider(primary),
    secondaryProvider: provider(secondary),
    condition,
  };
}

function settings(id: string, color: ProviderColor, custom: Record<string, string>): ProviderSettingsEntry {
  return { ref: provider(id), settings: { custom, color } };
}

function config(overrides: Partial<Config>): Config {
  return { ...normalizeConfig(DEFAULT_CONFIG), ...overrides };
}

describe("normalizeConfig", () => {
  it("keeps one loadout entry per stat, at the first's position with the last's providers.", () => {
    const normalized = normalizeConfig(config({
      loadout: [entry("a", "p1", "s1"), entry("b", "p2", "s2"), entry("a", "p3", "s3")],
    }));

    expect(normalized.loadout.map((entry) => [entry.stat.id, entry.primaryProvider.id, entry.secondaryProvider.id]))
      .toEqual([["a", "p3", "s3"], ["b", "p2", "s2"]]);
  });

  it("keeps one provider settings and one provider state entry per provider.", () => {
    const normalized = normalizeConfig(config({
      providerSettings: {
        settings: [
          settings("x", ProviderColor.Red, { a: "1" }),
          settings("y", ProviderColor.None, {}),
          settings("x", ProviderColor.Blue, { a: "2" }),
        ],
      },
      providerState: {
        state: [
          { ref: provider("x"), state: { k: "1" } },
          { ref: provider("y"), state: {} },
          { ref: provider("x"), state: { k: "2" } },
        ],
      },
    }));

    expect(normalized.providerSettings.settings.map(({ ref, settings: s }) => [ref.id, s.color, s.custom]))
      .toEqual([["x", ProviderColor.Blue, { a: "2" }], ["y", ProviderColor.None, {}]]);
    expect(normalized.providerState.state.map((entry) => [entry.ref.id, entry.state]))
      .toEqual([["x", { k: "2" }], ["y", {}]]);
  });

  it("returns a copy: changing it leaves the input untouched.", () => {
    const input = config({
      providerSettings: { settings: [settings("x", ProviderColor.Red, { a: "1" })] },
      providerState: { state: [{ ref: provider("x"), state: { k: "1" } }] },
    });
    const snapshot = JSON.parse(JSON.stringify(input));

    const copy = normalizeConfig(input);
    copy.appearance.spacing = 9;
    copy.loadout[0]!.primaryProvider.id = "changed";
    copy.providerSettings.settings[0]!.settings.custom.a = "changed";
    copy.providerState.state[0]!.state.k = "changed";

    expect(input).toEqual(snapshot);
  });
});

describe("getProvidersInUse", () => {
  it("lists only the primary provider under an Always condition, each provider once at its first position.", () => {
    const providers = getProvidersInUse(config({
      loadout: [entry("a", "p", "hidden", always), entry("b", "q", "p")],
    }));

    expect(providers.map((ref) => ref.id)).toEqual(["p", "q"]);
  });
});
