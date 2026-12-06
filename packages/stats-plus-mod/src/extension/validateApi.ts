import type * as StatsPlusAPI from "@isaac-stats-plus/api";
import { ErrorWithContext } from "~/errors/ErrorWithContext";
import { isValidId } from "~/util/validation/isValidId";

/* Validation of everything addons hand to the API (spec 8.3). Each function throws on invalid input. */

const PROVIDER_COLORS: readonly StatsPlusAPI.ProviderColor[] = [
  "NONE", "GREY", "RED", "GREEN", "BLUE", "ORANGE", "MAGENTA", "CYAN",
];

type Raw = any;

function fail(message: string, context: Record<string, unknown> = {}): never {
  throw new ErrorWithContext(message, context);
}

function requireId(owner: string, id: Raw): string {
  if (typeof id !== "string") fail(`Expected ${owner} id (\`.id\`) to be a string.`, { id, idType: typeof id });
  if (id.length === 0) fail(`Expected ${owner} id (\`.id\`) to not be empty.`);
  if (!isValidId(id)) {
    fail(`Expected ${owner} id (\`.id\`) to contain only lowercase letters, digits and hyphen-minus signs.`, { id });
  }

  return id;
}

function requireText(owner: string, field: string, value: Raw): string {
  if (typeof value !== "string" || value.length === 0) {
    fail(`Expected ${owner} ${field} (\`.${field}\`) to be a non-empty string.`, { value, type: typeof value });
  }

  return value;
}

function requireFunction<T>(description: string, value: Raw): T {
  if (typeof value !== "function") fail(`Expected ${description} to be a function.`, { type: typeof value });
  return value as T;
}

function optionalObject(description: string, value: Raw): Record<string, Raw> | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "object" || value === null) {
    fail(`Expected ${description} to be an object.`, { type: typeof value });
  }

  return value;
}

function optionalArray(description: string, value: Raw): Raw[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) fail(`Expected ${description} to be an array.`, { type: typeof value });
  return value;
}

function mapValues<T>(
  record: Record<string, Raw> | undefined,
  validate: (value: Raw) => T,
): Record<string, T> | undefined {
  if (record === undefined) return undefined;
  return Object.fromEntries(Object.entries(record).map(([key, value]) => [key, validate(value)]));
}

function requireExtensionRef(description: string, ref: Raw): StatsPlusAPI.ExtensionRef {
  if (typeof ref !== "object") fail(`Expected ${description} to be an object.`, { ref, type: typeof ref });
  if (typeof ref.addon !== "string") fail(`Expected ${description} addon to be a string.`, { addon: ref.addon });
  if (typeof ref.id !== "string") fail(`Expected ${description} id to be a string.`, { id: ref.id });
  return ref as StatsPlusAPI.ExtensionRef;
}

interface SettingCommon<TType extends StatsPlusAPI.SettingType> {
  type: TType;
  name: string;
  description: string;
  initial(this: void): any;
}

function validateSettingCommon<TType extends StatsPlusAPI.SettingType>(
  type: TType,
  setting: Raw,
): SettingCommon<TType> {
  return {
    type,
    name: requireText("setting", "name", setting?.name),
    description: requireText("setting", "description", setting?.description),
    initial: requireFunction<(this: void) => any>("setting initial value getter (`.initial`)", setting?.initial),
  };
}

export function validateToggleSetting(toggle: Raw): StatsPlusAPI.ToggleSetting {
  return validateSettingCommon("TOGGLE", toggle);
}

export function validateRangeSetting(range: Raw): StatsPlusAPI.RangeSetting {
  const { min, max } = range ?? {};
  if (typeof min !== "number") {
    fail("Expected range setting min value (`.min`) to be a number.", { min, minType: typeof min });
  }

  if (typeof max !== "number") {
    fail("Expected range setting max value (`.max`) to be a number.", { max, maxType: typeof max });
  }

  // Oddity 11: the message says the opposite of the check.
  if (min >= max) {
    fail("Expected range setting min value (`.min`) to be greater than the max value (`.max`).", { min, max });
  }

  return { ...validateSettingCommon("RANGE", range), min, max };
}

export function validateSelectSetting<TOption extends StatsPlusAPI.SelectSettingAllowedValue>(
  select: Raw,
): StatsPlusAPI.SelectSetting<TOption> {
  const options = select?.options;
  if (!Array.isArray(options)) {
    fail("Expected select setting options (`.options`) to be an array.", { optionsType: typeof options });
  }

  options.forEach((option: Raw) => {
    if (typeof option !== "object") fail("Expected select setting options element to be an object.", { option });
    if (typeof option?.name !== "string" || option.name.length === 0) {
      fail("Expected select setting option's name to be a non-empty string.");
    }

    if (!["string", "boolean", "number"].includes(typeof option?.value)) {
      fail("Expected select setting option's value to be either a string, a number or a boolean", {
        optionName: option?.name,
        optionValueType: typeof option?.value,
      });
    }
  });

  return { ...validateSettingCommon("SELECT", select), options };
}

function validateSetting(setting: Raw): StatsPlusAPI.Setting<unknown> {
  if (setting?.type === "TOGGLE") return validateToggleSetting(setting);
  if (setting?.type === "RANGE") return validateRangeSetting(setting);
  if (setting?.type === "SELECT") return validateSelectSetting(setting);

  return fail("Unknown setting type.", { settingType: setting?.type });
}

function validateStateEntry(entry: Raw): StatsPlusAPI.State<unknown> {
  const persistent = entry?.persistent;
  if (persistent !== undefined && typeof persistent !== "boolean") {
    fail("Expected provider state persistency (`.persistent`) to be a boolean.", { persistentType: typeof persistent });
  }

  let encoder: StatsPlusAPI.StateEncoder<unknown> | undefined;
  if (entry?.encoder !== undefined) {
    if (persistent !== true) {
      fail("Expected state encoder (`.encoder`) to not be defined for non-persistent state entries.");
    }

    encoder = {
      encode: requireFunction("state encoder encode function (`.encode`)", entry.encoder.encode),
      decode: requireFunction("state encoder decode function (`.decode`)", entry.encoder.decode),
    };
  }

  return {
    persistent,
    encoder,
    initial: requireFunction("state initial value getter (`.initial`)", entry?.initial),
  };
}

function validateCompanionCondition(condition: Raw): StatsPlusAPI.CompanionConditionDefinition {
  return {
    id: requireId("condition", condition?.id),
    name: requireText("condition", "name", condition?.name),
    description: requireText("condition", "description", condition?.description),
  };
}

function validateDisplay(display: Raw): StatsPlusAPI.DisplaySettings<any, any> {
  if (typeof display !== "object" || display === null) {
    fail("Expected provider display settings (`display`) to be an object.", { displayType: typeof display });
  }

  if (typeof display.value !== "object" || display.value === null) {
    fail("Expected provider display value settings (`display.value`) to be an object.", { type: typeof display.value });
  }

  requireFunction("provider display value getter (`display.value.get`)", display.value.get);
  requireFunction("provider display value formatter (`display.value.format`)", display.value.format);

  const change = optionalObject("provider display change settings (`display.change`)", display.change);
  if (change !== undefined) {
    requireFunction("provider display change formatter (`display.change.format`)", change.format);
    requireFunction("provider display change compute function (`display.change.compute`)", change.compute);
    if (change.isPositive !== undefined) {
      requireFunction("provider display change isPositive function (`display.change.isPositive`)", change.isPositive);
    }
  }

  return display;
}

function validateTargets(targets: Raw): StatsPlusAPI.ExtensionRef[] | undefined {
  const list = optionalArray("provider targets (`.targets`)", targets);
  if (list === undefined) return undefined;
  if (list.length === 0) {
    fail("Expected provider targets (`.targets`) to be a non-empty array."
      + "Don't set this property if you intend to target all stats.");
  }

  return list.map((target) => requireExtensionRef("provider target", target));
}

function validateColor(color: Raw): StatsPlusAPI.ProviderColor | undefined {
  if (color === undefined || PROVIDER_COLORS.includes(color)) {
    return color;
  }

  const availableColors = PROVIDER_COLORS.map((name) => `"${name}"`).join(", ");
  return fail(`Expected provider color (\`.color\`) to be one of ${availableColors}.`, { color });
}

export function validateProvider(provider: Raw): StatsPlusAPI.Provider<any, any, any, any, any> {
  return {
    id: requireId("provider", provider?.id),
    name: requireText("provider", "name", provider?.name),
    description: requireText("provider", "description", provider?.description),
    targets: validateTargets(provider?.targets),
    display: validateDisplay(provider?.display),
    color: validateColor(provider?.color),
    computables: mapValues(
      optionalObject("provider computables (`.computables`)", provider?.computables),
      (computable) => requireFunction("computable", computable),
    ),
    conditions: mapValues(
      optionalObject("provider conditions (`.conditions`)", provider?.conditions),
      validateCompanionCondition,
    ),
    settings: mapValues(optionalObject("provider settings (`.settings`)", provider?.settings), validateSetting),
    state: mapValues(optionalObject("provider state (`.state`)", provider?.state), validateStateEntry),
    mount: requireFunction("provider mount function (`.mount`)", provider?.mount),
  };
}

export function validateStandaloneCondition(condition: Raw): StatsPlusAPI.StandaloneConditionDefinition {
  return {
    ...validateCompanionCondition(condition),
    mount: requireFunction("condition mount function (`.mount`)", condition?.mount),
  };
}

export function validateMiddleware<TArgs extends unknown[], TReturnType>(
  middleware: Raw,
): StatsPlusAPI.Middleware<TArgs, TReturnType> {
  const id = requireId("middleware", middleware?.id);
  const name = requireText("middleware", "name", middleware?.name);
  const description = requireText("middleware", "description", middleware?.description);

  const target = middleware?.target;
  if (typeof target !== "object") {
    fail("Expected computable target (`.target`) to be an object.", { type: typeof target });
  }

  requireExtensionRef("computable target provider (`.target.provider`)", target.provider ?? {});
  if (typeof target.computable !== "string") {
    fail("Expected computable target computable (`.target.computable`) to be a string.", {
      type: typeof target.computable,
    });
  }

  const { priority } = middleware;
  if (typeof priority !== "number" || priority % 1 > 0) {
    fail("Expected middleware priority (`.priority`) to be an integer number.", { priority, type: typeof priority });
  }

  // Oddity 11: "positive" allows 0.
  if (priority < 0) fail("Expected middleware priority (`.priority`) to be positive.", { priority });

  return {
    id,
    name,
    description,
    target,
    priority,
    intercept: requireFunction("middleware intercept function (`.intercept`)", middleware?.intercept),
  };
}

export function validateAddon(addon: Raw): StatsPlusAPI.Addon {
  return {
    id: requireId("addon", addon?.id),
    name: requireText("addon", "name", addon?.name),
    providers: optionalArray("addon providers (`.providers`)", addon?.providers)?.map(validateProvider),
    conditions: optionalArray("addon conditions (`.conditions`)", addon?.conditions)
      ?.map(validateStandaloneCondition),
    middleware: optionalArray("addon middleware (`.middleware`)", addon?.middleware)?.map(validateMiddleware),
  };
}
