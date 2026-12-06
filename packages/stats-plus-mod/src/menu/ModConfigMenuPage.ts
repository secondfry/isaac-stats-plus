import { toFixed } from "@isaac-stats-plus/common";
import { ModConfigMenuOptionType } from "isaac-typescript-definitions";
import { rescale } from "~/util/math/rescale";

const MAX_TEXT_LENGTH = 40;
const ELLIPSIS = "...";
const HEADING_DECORATION = "||||||||||";
const HEADING_COLOR: [number, number, number] = [0.0549, 0.0549, 0.2157];
const SUBHEADING_DECORATION = "|||";
const SUBHEADING_COLOR: [number, number, number] = [0.1922, 0.0627, 0.2353];
const FALLBACK_SELECT_COLOR: [number, number, number] = [0.35294, 0.11765, 0.04706];
const SCROLL_RANGE: [number, number] = [0, 10];
const RANGE_PRECISION = 2;

interface MenuSetting<TValue> {
  name: string;
  description: string[];
  condition?(): boolean;
  retrieve(): TValue | undefined;
  update(value: TValue): void;
}

export interface MenuOption<TValue> {
  name: string;
  value: TValue;
}

export interface MenuSelect<TValue> extends MenuSetting<TValue> {
  options: readonly MenuOption<TValue>[];
  fallback(): MenuOption<TValue>;
  /** Value identity for matching; defaults to the value itself. */
  key?(value: TValue): unknown;
}

export interface MenuRange extends MenuSetting<number> {
  min: number;
  max: number;
  format?(value: number): string;
}

/** Oddity: trimmed at exactly 40 characters, not only above. */
function formatText(text: string, decoration?: string): string {
  const trimmed = (MAX_TEXT_LENGTH > text.length)
    ? text
    : `${text.slice(0, MAX_TEXT_LENGTH - ELLIPSIS.length)}${ELLIPSIS}`;

  return (decoration === undefined) ? trimmed : `${decoration}  ${trimmed}  ${decoration}`;
}

function formatOption(name: string, option: string): string {
  return formatText(`${name}: ${option}`);
}

/** One Mod Config Menu subcategory of the Stats+ page. */
export class ModConfigMenuPage {
  public constructor(
    private readonly modConfigMenu: ModConfigMenuInterface,
    private readonly category: string,
    private readonly subcategory: string,
  ) {}

  public heading(text: string): this {
    this.modConfigMenu.AddTitle(this.category, this.subcategory, formatText(text, HEADING_DECORATION), HEADING_COLOR);
    return this;
  }

  public subheading(text: string): this {
    this.modConfigMenu.AddTitle(
      this.category,
      this.subcategory,
      formatText(text, SUBHEADING_DECORATION),
      SUBHEADING_COLOR,
    );
    return this;
  }

  public space(): this {
    this.modConfigMenu.AddSpace(this.category, this.subcategory);
    return this;
  }

  public readonly(name: string, value: string | undefined): this {
    const text = formatOption(name, value ?? "?");
    this.modConfigMenu.AddText(this.category, this.subcategory, () => text);
    return this;
  }

  public toggle(toggle: MenuSetting<boolean>): this {
    if (toggle.condition?.() === false) {
      return this;
    }

    this.modConfigMenu.AddSetting(this.category, this.subcategory, {
      // eslint-disable-next-line @typescript-eslint/prefer-ts-expect-error
      // @ts-ignore
      Type: ModConfigMenuOptionType.BOOLEAN,
      Info: toggle.description,
      Display: () => formatOption(toggle.name, (toggle.retrieve() === true) ? "Yes" : "No"),
      CurrentSetting: () => toggle.retrieve() ?? false,
      OnChange: (value) => toggle.update(value === true),
    });

    return this;
  }

  /** A 0–10 scroll mapped linearly onto min–max; stored values keep 2 decimals. */
  public range(range: MenuRange): this {
    if (range.condition?.() === false) {
      return this;
    }

    const bounds: [number, number] = [range.min, range.max];
    const current = (): number => range.retrieve() ?? (range.min + range.max) / 2;
    const format = range.format ?? ((value: number) => value.toString());

    this.modConfigMenu.AddSetting(this.category, this.subcategory, {
      // eslint-disable-next-line @typescript-eslint/prefer-ts-expect-error
      // @ts-ignore
      Type: ModConfigMenuOptionType.SCROLL,
      Info: range.description,
      Display: () => {
        const scroll = Math.round(rescale(current(), bounds, SCROLL_RANGE));
        return formatOption(range.name, `$scroll${scroll} (${format(current())})`);
      },
      CurrentSetting: () => Math.round(rescale(toFixed(current(), RANGE_PRECISION), bounds, SCROLL_RANGE)),
      OnChange: (value) => range.update(toFixed(rescale(Number(value), SCROLL_RANGE, bounds), RANGE_PRECISION)),
    });

    return this;
  }

  /** Option indices on a NUMBER setting; a stored value matching no option shows the fallback in brown-red. */
  public select<TValue>(select: MenuSelect<TValue>): this {
    if (select.options.length === 0) {
      throw new Error("ModConfigMenuPage.select requires at least one option, yet none were provided.");
    }

    if (select.condition?.() === false) {
      return this;
    }

    const key = (value: TValue): unknown => select.key?.(value) ?? value;
    const indexByKey = new Map(select.options.map((option, index) => [key(option.value), index]));
    const indexOf = (value: TValue | undefined): number | undefined => (
      (value === undefined) ? undefined : indexByKey.get(key(value))
    );

    const storedIndex = indexOf(select.retrieve());
    const storedOption = (storedIndex === undefined) ? undefined : select.options[storedIndex];
    const shownOption = storedOption ?? select.fallback();

    this.modConfigMenu.AddSetting(this.category, this.subcategory, {
      // eslint-disable-next-line @typescript-eslint/prefer-ts-expect-error
      // @ts-ignore
      Type: ModConfigMenuOptionType.NUMBER,
      Info: select.description,
      Minimum: 0,
      Maximum: indexByKey.size - 1,
      Display: () => formatOption(select.name, shownOption.name),
      Color: (storedOption === undefined) ? FALLBACK_SELECT_COLOR : undefined,
      CurrentSetting: () => {
        const index = indexOf(select.retrieve()) ?? 0;
        if (select.options[index] === undefined) {
          throw new Error("No matching index found for an option returned by .retrieve().");
        }

        return index;
      },
      OnChange: (value) => {
        const next = select.options[Number(value)]?.value ?? select.options[0]!.value;
        const current = select.retrieve();
        if (current !== undefined ? key(current) === key(next) : next === undefined) {
          return;
        }

        select.update(next);
      },
    });

    return this;
  }
}
