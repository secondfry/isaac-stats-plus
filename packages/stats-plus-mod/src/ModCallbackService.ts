import type { CallbackPriority } from "isaac-typescript-definitions";
import { ErrorWithContext } from "~/errors/ErrorWithContext";
import { jsonSerializer } from "~/jsonSerializer";
import { Logger } from "~/Logger";

type AnyCallback = (...args: any[]) => unknown;

/** Adds callbacks to the Stats+ mod wrapped so a throw reaches the game as a string with context (spec 9). */
export class ModCallbackService {
  private readonly logger = Logger.for("ModCallbackService");

  private readonly wrappedCallbacks = new Map<AnyCallback, AnyCallback>();

  public constructor(private readonly mod: Mod) {}

  public addCallback<TCallbackType extends keyof AddCallbackParameters>(
    callbackType: TCallbackType,
    ...callbackData: AddCallbackParameters[TCallbackType]
  ): void {
    this.logger.debug("Adding a callback.", { callbackType });

    const [callbackFn, ...callbackArgs] = callbackData;
    this.mod.AddCallback<any>(callbackType, this.wrap<any[], unknown>(callbackType, callbackFn), ...callbackArgs);

    this.logger.debug("Successfully added a callback.", { callbackType });
  }

  public addPriorityCallback<TCallbackType extends keyof AddCallbackParameters>(
    callbackType: TCallbackType,
    priority: CallbackPriority,
    ...callbackData: AddCallbackParameters[TCallbackType]
  ): void {
    this.logger.debug("Adding a priority callback.", { callbackType });

    const [callbackFn, ...callbackArgs] = callbackData;
    const wrapped = this.wrap<any[], unknown>(callbackType, callbackFn);
    this.mod.AddPriorityCallback<any>(callbackType, priority, wrapped, ...callbackArgs);

    this.logger.debug("Successfully added a priority callback.", { callbackType });
  }

  public removeCallback<TCallbackType extends keyof AddCallbackParameters>(
    callbackType: TCallbackType,
    callbackFn: AddCallbackParameters[TCallbackType][0],
  ): void {
    this.logger.debug("Removing a callback.", { callbackType });

    const wrappedCallbackFn = this.wrappedCallbacks.get(callbackFn);
    if (wrappedCallbackFn === undefined) {
      return;
    }

    this.wrappedCallbacks.delete(callbackFn);
    this.mod.RemoveCallback(callbackType, wrappedCallbackFn);

    this.logger.debug("Successfully removed a callback.", { callbackType });
  }

  private wrap<TArgs extends unknown[], TReturnType>(
    callbackType: keyof AddCallbackParameters,
    callbackFn: (...args: TArgs) => TReturnType,
  ): (...args: TArgs) => TReturnType {
    const wrapped = (...args: TArgs): TReturnType => {
      try {
        return callbackFn(...args);
      } catch (e: unknown) {
        const err = (e instanceof Error) ? e : new Error(jsonSerializer.encode(e));

        // eslint-disable-next-line @typescript-eslint/no-throw-literal -- Isaac expects a string to be thrown
        throw new ErrorWithContext("Uncaught error in mod callback", { callbackType }, err)
          .getFullMessage(jsonSerializer);
      }
    };

    this.wrappedCallbacks.set(callbackFn, wrapped);
    return wrapped;
  }
}
