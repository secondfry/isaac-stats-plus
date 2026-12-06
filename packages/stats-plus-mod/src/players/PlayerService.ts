import type { ModCallbackService } from "~/ModCallbackService";
import { BabySubType, ModCallback, PlayerType } from "isaac-typescript-definitions";
import { Player } from "~/players/Player";
import { Logger } from "~/Logger";

/** The kept players and the player-change reload trigger. */
export class PlayerService {
  private readonly onPostPlayerInitCallback = this.onPostPlayerInit.bind(this);
  private readonly onPostUpdateCallback = this.onPostUpdate.bind(this);

  private readonly logger = Logger.for("PlayerService");

  private players: Player[] = [];
  private playerInitSeen = false;
  private numPlayers = 0;

  public constructor(
    private readonly isaac: typeof Isaac,
    private readonly game: Game,
    private readonly modCallbacks: ModCallbackService,
    private readonly requestReload: () => void,
  ) {}

  public getMainPlayer(): Player | undefined {
    return this.players.find((player) => player.isMainPlayer());
  }

  /** Known bug: matches the stored player type, so an in-place type change is no longer found. */
  public getPlayerByEntity(entityPlayer: EntityPlayer): Player | undefined {
    return this.players.find((player) => (
      entityPlayer.Index === player.entityPlayer.Index
      && entityPlayer.GetPlayerType() === player.entityPlayer.GetPlayerType()
    ));
  }

  public getPlayers(): Player[] {
    return this.players.slice();
  }

  public reload(): void {
    this.modCallbacks.removeCallback(ModCallback.POST_UPDATE, this.onPostUpdateCallback);
    this.modCallbacks.removeCallback(ModCallback.POST_PLAYER_INIT, this.onPostPlayerInitCallback);

    this.modCallbacks.addCallback(ModCallback.POST_PLAYER_INIT, this.onPostPlayerInitCallback);
    this.modCallbacks.addCallback(ModCallback.POST_UPDATE, this.onPostUpdateCallback);

    this.players = this.findKeptPlayers();
    this.numPlayers = this.game.GetNumPlayers();
    this.logger.debug("Recomputed current players.", { playerCount: this.players.length });
  }

  /** Forgets the exited run's players, whose entities are freed. */
  public unregister(): void {
    this.players = [];
  }

  private findKeptPlayers(): Player[] {
    const kept: EntityPlayer[] = [];
    const controllerIndices = new Set<number>();

    for (let i = 0; i < this.game.GetNumPlayers(); i += 1) {
      const entityPlayer = this.isaac.GetPlayer(i);
      if (entityPlayer !== undefined && this.isKept(entityPlayer, kept, controllerIndices)) {
        controllerIndices.add(entityPlayer.ControllerIndex);
        kept.push(entityPlayer);
      }
    }

    return kept.map((entityPlayer, index) => new Player(entityPlayer, index));
  }

  private isKept(entityPlayer: EntityPlayer, kept: EntityPlayer[], controllerIndices: Set<number>): boolean {
    // Co-op babies and Tainted Forgotten's soul.
    if (entityPlayer.GetBabySkin() !== BabySubType.UNASSIGNED || entityPlayer.GetPlayerType() === PlayerType.SOUL_B) {
      return false;
    }

    // A second entity on one controller is skipped, except Esau right after Jacob (assumed, not observed: Strawman, the Forgotten's soul and Soul of Jacob share the owner's controller).
    const isEsauAfterJacob = entityPlayer.GetPlayerType() === PlayerType.ESAU
      && kept[kept.length - 1]?.GetPlayerType() === PlayerType.JACOB;

    return !controllerIndices.has(entityPlayer.ControllerIndex) || isEsauAfterJacob;
  }

  private onPostPlayerInit(): void {
    this.playerInitSeen = true;
  }

  private onPostUpdate(): void {
    // A player can disappear without a POST_PLAYER_INIT (e.g. Clicker merging Jacob & Esau); the count change catches it.
    if (!this.playerInitSeen && this.game.GetNumPlayers() === this.numPlayers) {
      return;
    }

    this.playerInitSeen = false;

    this.logger.info("Requesting a full reload due to the change of active players.");
    this.requestReload();
  }
}
