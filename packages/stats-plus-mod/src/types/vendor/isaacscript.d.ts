/** @noSelf */
declare interface ModConfigMenuInterface {
  AddTitle(
    categoryName: string,
    subcategoryName: string,
    text: string,
    color?: [number, number, number],
  ): void;
}

/** Mod Config Menu Impure sets this beside `ModConfigMenu`; Pure sets only `ModConfigMenu`; other menus may set either. */
declare const MCM: ModConfigMenuInterface | undefined;

declare interface ModConfigMenuSetting {
  Color?: [number, number, number];
}
