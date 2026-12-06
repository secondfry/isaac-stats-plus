import type { ExtensionRef } from "~/extension/refs";
import type { Slot } from "~/loadout/MountedSlot";
import type { PlayerService } from "~/players/PlayerService";
import type { ConfigService } from "~/config/ConfigService";
import type { GameService } from "~/GameService";
import { Challenge, Difficulty, PlayerType } from "isaac-typescript-definitions";
import { isRepentancePlus } from "~/GameService";
import {
  damage, luck, range, shotSpeed, speed, tears,
} from "~/core/stats";
import { ErrorWithContext } from "~/errors/ErrorWithContext";

export type Position = [x: number, y: number];

type Layout = [ExtensionRef, number][];

// Base y per stat; x is always 17.
const JACOB_AND_ESAU: Layout = [[speed, 87], [tears, 96], [damage, 110], [range, 124], [shotSpeed, 138], [luck, 152]];
const MULTIPLE_PLAYERS: Layout = [[speed, 84], [tears, 98], [damage, 112], [range, 126], [shotSpeed, 140], [luck, 154]];
const SINGLE_PLAYER: Layout = [[speed, 88], [tears, 100], [damage, 112], [range, 124], [shotSpeed, 136], [luck, 148]];

/** Where a slot's text goes, mirroring the vanilla stat HUD. */
export class StatPositions {
  private readonly statFont = Font();

  public constructor(
    private readonly isaac: typeof Isaac,
    private readonly game: Game,
    private readonly playerService: PlayerService,
    private readonly configService: ConfigService,
    private readonly gameService: GameService,
  ) {
    this.statFont.Load("font/luaminioutlined.fnt");
  }

  /** `textBefore` is the text drawn left of this one; its width shifts the position. */
  public getPosition(slot: Slot, textBefore: string | undefined): Position {
    const players = this.playerService.getPlayers();
    let [x, y] = this.getBasePosition(slot.stat);

    if (slot.player.index > 0) {
      x += 4;
      y += 7;
    }

    if (textBefore !== undefined) {
      x += textBefore.split("").reduce((width, char) => width + this.statFont.GetCharacterWidth(char), 0);
    }

    x += this.game.ScreenShakeOffset.X + Options.HUDOffset * 20;
    y += this.game.ScreenShakeOffset.Y + Options.HUDOffset * 12;

    const bethanies = [PlayerType.BETHANY, PlayerType.BETHANY_B];
    if (players.some(({ entityPlayer }) => bethanies.includes(entityPlayer.GetPlayerType()))) {
      y += 9;
    }

    // unobserved: ITD documents GetPlayer as returning undefined before any player exists.
    if ((this.isaac.GetPlayer(0) as EntityPlayer | undefined)?.GetPlayerType() === PlayerType.JACOB) {
      y += 16;
    }

    // No difficulty/achievement icon row.
    if (
      this.game.Difficulty === Difficulty.NORMAL
      && this.isaac.GetChallenge() === Challenge.NULL
      && this.gameService.areAchievementsEnabled()
    ) {
      y -= 16;
    }

    x += this.configService.getConfig().appearance.spacing;

    if (isRepentancePlus()) {
      y += 2;
    }

    return [x, y];
  }

  private getBasePosition(stat: ExtensionRef): Position {
    const layout = this.getLayout();
    const y = layout.find(([candidate]) => candidate === stat)?.[1];
    if (y === undefined) {
      throw new ErrorWithContext("Unsupported stat.", { stat });
    }

    return [17, y];
  }

  private getLayout(): Layout {
    if (this.playerService.getMainPlayer()?.entityPlayer.GetPlayerType() === PlayerType.JACOB) {
      return JACOB_AND_ESAU;
    }

    return (this.playerService.getPlayers().length > 1) ? MULTIPLE_PLAYERS : SINGLE_PLAYER;
  }
}
