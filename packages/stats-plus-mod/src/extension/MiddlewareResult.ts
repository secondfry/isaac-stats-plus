import type * as StatsPlusAPI from "@isaac-stats-plus/api";

/** What ctx.ignore/updateWith/finishWith return; a middleware must return one of these. */
export class MiddlewareResult implements StatsPlusAPI.MiddlewareIntermediateValue<unknown> {
  public constructor(
    public readonly value: unknown,
    public readonly done: boolean,
  ) {}
}
