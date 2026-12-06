import type { Config } from "~/config/Config";
import type { Unvalidated } from "~/util/Unvalidated";
import { DEFAULT_CONFIG } from "~/config/Config";
import { normalizeConfig } from "~/config/configAccess";
import { migrateConfig } from "~/config/migrations";
import { validateConfig } from "~/config/validateConfig";
import { jsonSerializer } from "~/jsonSerializer";
import { ErrorWithContext } from "~/errors/ErrorWithContext";
import { Logger } from "~/Logger";

/** Owns the saved config: load → migrate → validate on reload, and one save per change (spec 6). */
export class ConfigService {
  private readonly logger = Logger.for("ConfigService");

  private config: Config | undefined;

  public constructor(
    private readonly mod: Mod,
    private readonly requestReload: () => void,
  ) {}

  public getConfig(): Config {
    if (this.config === undefined) {
      throw new Error("ConfigService has not been initialized.");
    }

    return this.config;
  }

  public reload(): void {
    this.setConfig(this.load());
    this.save(this.getConfig());
  }

  public updateConfig(update: (config: Config) => void): void {
    try {
      const config = normalizeConfig(this.getConfig());
      update(config);
      this.save(config);
    } catch (e) {
      throw new ErrorWithContext("Error during config update and save.", {}, e as Error);
    }
  }

  public updateConfigAndReload(update: (config: Config) => void): void {
    this.updateConfig(update);

    this.logger.info("Requesting a full reload due to the config changes...");
    this.requestReload();
  }

  private setConfig(config: Config): void {
    this.config = config;
    Logger.setMinimumLevel(config.logLevel);
  }

  private save(config: Config): void {
    try {
      const encoded = jsonSerializer.encode(config);
      this.setConfig(normalizeConfig(config));
      this.mod.SaveData(encoded);
      this.logger.debug("Successfully saved the given config.");
    } catch (e) {
      this.logger.error("Failed to save the given config.", e);
      throw e;
    }
  }

  private load(): Config {
    if (!this.mod.HasData()) {
      this.logger.info("No data stored, returning default config.");
      return normalizeConfig(DEFAULT_CONFIG);
    }

    try {
      const raw = jsonSerializer.decode<Unvalidated<Config>>(this.mod.LoadData());
      const config = normalizeConfig(validateConfig(migrateConfig(raw)));

      this.logger.info("Successfully loaded stored config.");
      return config;
    } catch (e) {
      this.logger.error("Failed to load stored config, returning default config instead.", e);
      return normalizeConfig(DEFAULT_CONFIG);
    }
  }
}
