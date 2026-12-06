/** A kept player; `index` is the Stats+ player index, not the game's `GetPlayer` index (spec 2). */
export class Player {
  public constructor(
    public readonly entityPlayer: EntityPlayer,
    public readonly index: number,
  ) {}

  public isMainPlayer(): boolean {
    return this.index === 0;
  }
}
