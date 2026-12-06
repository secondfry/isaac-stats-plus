import type { MenuSection, MenuServices } from "~/menu/menuSections";
import type { ModCallbackService } from "~/ModCallbackService";
import { ModCallback } from "isaac-typescript-definitions";
import { ModConfigMenuPage } from "~/menu/ModConfigMenuPage";
import { Logger } from "~/Logger";

const CATEGORY_NAME = "Stats+";
const CATEGORY_DESCRIPTION = "Choose what, how, and when to display Stats+ data.";

/**
 * Rebuilds the Stats+ page on every reload. The `ModConfigMenu` global is read once, on the first update;
 * reloads before that register nothing, so the page appears with the first reload after a run starts (spec 7.1).
 */
export class ModConfigMenuService {
  private readonly logger = Logger.for("ModConfigMenuService");
  private readonly onFirstUpdateCallback = this.onFirstUpdate.bind(this);

  private modConfigMenu: { value: ModConfigMenuInterface | undefined } | undefined;

  public constructor(
    private readonly modCallbacks: ModCallbackService,
    private readonly readModConfigMenu: () => ModConfigMenuInterface | undefined,
    private readonly services: MenuServices,
    private readonly sections: MenuSection[],
  ) {
    this.modCallbacks.addCallback(ModCallback.POST_UPDATE, this.onFirstUpdateCallback);
  }

  public reload(): void {
    if (this.modConfigMenu === undefined) {
      this.logger.info("Mod Config Menu is not read yet, skipping the menu registration.");
      return;
    }

    const modConfigMenu = this.modConfigMenu.value;
    if (modConfigMenu === undefined) {
      this.logger.info("No Mod Config Menu is present, skipping the registration of ModConfigMenuService.");
      return;
    }

    this.logger.info("Registering Mod Config Menu.", { modConfigMenuVersion: modConfigMenu.Version });
    modConfigMenu.RemoveCategory(CATEGORY_NAME);
    modConfigMenu.UpdateCategory(CATEGORY_NAME, {
      Name: CATEGORY_NAME,
      Info: CATEGORY_DESCRIPTION,
      IsOld: false,
    });

    this.sections.forEach((section) => {
      section.register(new ModConfigMenuPage(modConfigMenu, CATEGORY_NAME, section.name), this.services);
    });
  }

  private onFirstUpdate(): void {
    this.modConfigMenu = { value: this.readModConfigMenu() };
    this.modCallbacks.removeCallback(ModCallback.POST_UPDATE, this.onFirstUpdateCallback);
  }
}
