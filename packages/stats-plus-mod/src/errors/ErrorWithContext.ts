import type { JsonSerializer } from "~/jsonSerializer";
import { errorMessage } from "@isaac-stats-plus/common";
import { tryCatch } from "~/util/functional/tryCatch";

export class ErrorWithContext extends Error {
  public constructor(
    message: string,
    public readonly context: Record<keyof never, unknown>,
    public readonly relatedError?: unknown,
  ) {
    super(message);
  }

  public getFullMessage(jsonSerializer: JsonSerializer): string {
    const encode = (value: unknown): string => tryCatch(
      () => jsonSerializer.encode(value),
      () => "(encode error)",
    );
    const encodedContext = encode(this.context);

    if (this.relatedError === undefined) {
      return `${this.message} (${encodedContext})`;
    }

    // Not tostring: tstl's Error __tostring calls debug.getinfo; the game reportedly lacks `debug` without --luadebug (unobserved).
    const relatedErrorMessage = (this.relatedError instanceof ErrorWithContext)
      ? this.relatedError.getFullMessage(jsonSerializer)
      : errorMessage(this.relatedError, encode);

    return `${this.message} (${encodedContext}) -> ${relatedErrorMessage}`;
  }
}
