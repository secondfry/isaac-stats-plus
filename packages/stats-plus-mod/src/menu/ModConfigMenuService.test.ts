import type { MenuSection, MenuServices } from "~/menu/menuSections";
import { mock } from "vitest-mock-extended";
import { ModCallback } from "isaac-typescript-definitions";
import { ModConfigMenuService } from "~/menu/ModConfigMenuService";
import { ModCallbackService } from "~/ModCallbackService";
import { createModMockWithEvents } from "~/testing/mocks/createModMockWithEvents";

describe("ModConfigMenuService", () => {
  function setup(modConfigMenu: ModConfigMenuInterface | undefined): {
    modWithEvents: ReturnType<typeof createModMockWithEvents>;
    sections: ReturnType<typeof mock<MenuSection>>[];
    service: ModConfigMenuService;
  } {
    const modWithEvents = createModMockWithEvents();
    const sections = [mock<MenuSection>(), mock<MenuSection>()];
    const service = new ModConfigMenuService(
      new ModCallbackService(modWithEvents.mod),
      () => modConfigMenu,
      mock<MenuServices>(),
      sections,
    );

    return { modWithEvents, sections, service };
  }

  describe("reload", () => {
    it("registers every section once Mod Config Menu has been read.", () => {
      const { modWithEvents, sections, service } = setup(mock<ModConfigMenuInterface>());

      modWithEvents.fire(ModCallback.POST_UPDATE);
      service.reload();

      sections.forEach((section) => expect(section.register).toHaveBeenCalledTimes(1));
    });

    it("registers nothing before the first update.", () => {
      const { sections, service } = setup(mock<ModConfigMenuInterface>());

      service.reload();

      sections.forEach((section) => expect(section.register).toHaveBeenCalledTimes(0));
    });

    it("registers nothing if Mod Config Menu is unavailable.", () => {
      const { modWithEvents, sections, service } = setup(undefined);

      modWithEvents.fire(ModCallback.POST_UPDATE);
      service.reload();

      sections.forEach((section) => expect(section.register).toHaveBeenCalledTimes(0));
    });
  });
});
