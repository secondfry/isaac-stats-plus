import type { Mocked } from "~/testing/types/Mocked";
import type { ModMockWithEvents } from "~/testing/mocks/createModMockWithEvents";
import { mock } from "vitest-mock-extended";
import { BabySubType, ModCallback } from "isaac-typescript-definitions";
import { PlayerService } from "~/players/PlayerService";
import { createModMockWithEvents } from "~/testing/mocks/createModMockWithEvents";
import { ModCallbackService } from "~/ModCallbackService";

describe("PlayerService", () => {
  let isaac: Mocked<typeof Isaac>;
  let game: Mocked<Game>;
  let modWithEvents: ModMockWithEvents;
  let requestReload: ReturnType<typeof vi.fn>;
  let playerService: PlayerService;

  beforeEach(() => {
    isaac = mock<typeof Isaac>();
    game = mock<Game>();
    modWithEvents = createModMockWithEvents();
    requestReload = vi.fn();
    playerService = new PlayerService(isaac, game, new ModCallbackService(modWithEvents.mod), requestReload);
  });

  describe("getPlayers", () => {
    it("requests a reload once, one tick after the player init.", () => {
      const entityPlayer = mock<EntityPlayer>();
      game.GetNumPlayers.mockReturnValue(1);
      isaac.GetPlayer.calledWith(0).mockReturnValue(entityPlayer);

      playerService.reload();

      expect(requestReload).toHaveBeenCalledTimes(0);
      modWithEvents.fire(ModCallback.POST_PLAYER_INIT, entityPlayer);
      expect(requestReload).toHaveBeenCalledTimes(0);
      modWithEvents.fire(ModCallback.POST_UPDATE);
      expect(requestReload).toHaveBeenCalledTimes(1);
      modWithEvents.fire(ModCallback.POST_UPDATE);
      expect(requestReload).toHaveBeenCalledTimes(1);
    });

    it("requests a reload when a player is removed without a player init.", () => {
      game.GetNumPlayers.mockReturnValue(2);
      isaac.GetPlayer.mockReturnValue(mock<EntityPlayer>());

      playerService.reload();

      modWithEvents.fire(ModCallback.POST_UPDATE);
      expect(requestReload).toHaveBeenCalledTimes(0);
      game.GetNumPlayers.mockReturnValue(1);
      modWithEvents.fire(ModCallback.POST_UPDATE);
      expect(requestReload).toHaveBeenCalledTimes(1);
    });
  });

  describe("unregister", () => {
    it("forgets the players of the exited run.", () => {
      const entityPlayer = mock<EntityPlayer>();
      entityPlayer.GetBabySkin.mockReturnValue(BabySubType.UNASSIGNED);
      game.GetNumPlayers.mockReturnValue(1);
      isaac.GetPlayer.calledWith(0).mockReturnValue(entityPlayer);

      playerService.reload();
      expect(playerService.getPlayers()).toHaveLength(1);

      playerService.unregister();
      expect(playerService.getPlayers()).toHaveLength(0);
    });
  });
});
