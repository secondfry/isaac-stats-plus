import type * as StatsPlusAPI from "@isaac-stats-plus/api";
import type { ExtensionRef } from "~/extension/refs";
import { refKey } from "~/extension/refs";
import { MiddlewareResult } from "~/extension/MiddlewareResult";
import { ErrorWithContext } from "~/errors/ErrorWithContext";

type AnyMiddleware = StatsPlusAPI.Middleware<unknown[], unknown>;

export function computableKey(provider: ExtensionRef, computable: string): string {
  return `${refKey(provider)}#${computable}`;
}

/** A registered middleware with the addon it came from. */
export interface RegisteredMiddleware {
  ref: ExtensionRef;
  middleware: AnyMiddleware;
}

function intercept(middleware: AnyMiddleware, args: unknown[], current: unknown): MiddlewareResult {
  const result = middleware.intercept({
    args,
    current,
    ignore: () => new MiddlewareResult(current, false),
    updateWith: (value) => new MiddlewareResult(value, false),
    finishWith: (value) => new MiddlewareResult(value, true),
  });

  if (!(result instanceof MiddlewareResult)) {
    throw new ErrorWithContext(
      "Middleware .intercept(ctx) function must return an intermediate value"
      + " from either ctx.ignore(), ctx.updateWith(value) or ctx.finishWith(value)",
      { intermediateValue: result },
    );
  }

  return result;
}

/** The middleware chain of one (provider, computable) pair, run in ascending priority. */
export class Computable {
  private readonly middleware = new Map<string, RegisteredMiddleware>();
  private sorted: RegisteredMiddleware[] = [];

  public has(ref: ExtensionRef): boolean {
    return this.middleware.has(refKey(ref));
  }

  public register(entry: RegisteredMiddleware): void {
    this.middleware.set(refKey(entry.ref), entry);
    // tstl's sort is not stable: equal priorities keep registration (Map insertion) order through the index.
    this.sorted = Array.from(this.middleware.values())
      .map((registered, order) => ({ entry: registered, order }))
      .sort((a, b) => ((a.entry.middleware.priority !== b.entry.middleware.priority)
        ? a.entry.middleware.priority - b.entry.middleware.priority
        : a.order - b.order))
      .map(({ entry }) => entry);
  }

  public compute(args: unknown[], initial: unknown): unknown {
    let current = new MiddlewareResult(initial, false);

    // eslint-disable-next-line no-restricted-syntax
    for (const { middleware } of this.sorted) {
      current = intercept(middleware, args, current.value);
      if (current.done) {
        break;
      }
    }

    return current.value;
  }
}
