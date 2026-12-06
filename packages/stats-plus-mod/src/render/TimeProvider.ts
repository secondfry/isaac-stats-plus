import type { ModCallbackService } from "~/ModCallbackService";
import { ModCallback } from "isaac-typescript-definitions";
import { Time } from "~/metric/Time";
import { constrain } from "~/util/math/constrain";

export type Easing = (progress: number) => number;

export const easeOut: Easing = (progress) => (1 - (1 - progress) ** 3);
export const linear: Easing = (progress) => progress;

interface InterpolationOptions<TValue extends number | number[]> {
  output: [start: TValue, end: TValue];
  easing: Easing;
  duration: Time;
  start?: Time;
}

export interface Interpolation<TValue extends number | number[]> {
  value: TValue;
  startTime: Time;
  finishTime: Time;
}

function interpolateScalar(min: number, max: number, progress: number): number {
  return min + (max - min) * progress;
}

/** Stats+ ticks: game frames plus half a tick on every other render frame, frozen while paused (spec 2). */
export class TimeProvider {
  private readonly onPostRenderCallback = this.onPostRender.bind(this);

  private lastRenderTime = Time.never();

  public constructor(
    private readonly modCallbacks: ModCallbackService,
    private readonly game: Game,
    private readonly isaac: typeof Isaac,
  ) {}

  public getLastRenderTime(): Time {
    return this.lastRenderTime;
  }

  public reload(): void {
    this.modCallbacks.removeCallback(ModCallback.POST_RENDER, this.onPostRenderCallback);
    this.modCallbacks.addCallback(ModCallback.POST_RENDER, this.onPostRenderCallback);
  }

  public interpolate<TValue extends number | number[]>(options: InterpolationOptions<TValue>): Interpolation<TValue> {
    const [min, max] = options.output;
    const start = options.start ?? Time.never();
    const progress = options.easing(constrain(
      (this.lastRenderTime.getTicks() - start.getTicks()) / options.duration.getTicks(),
      [0, 1],
    ));

    const value = (Array.isArray(min) && Array.isArray(max))
      ? this.interpolateArray(min, max, progress)
      : interpolateScalar(min as number, max as number, progress);

    return {
      value: value as TValue,
      startTime: start,
      finishTime: Time.ticks(start.getTicks() + options.duration.getTicks()),
    };
  }

  private interpolateArray(min: number[], max: number[], progress: number): number[] {
    if (min.length !== max.length) {
      throw new Error("Both arrays must have an equal length when interpolating.");
    }

    return min.map((_, i) => interpolateScalar(min[i]!, max[i]!, progress));
  }

  private onPostRender(): void {
    if (this.game.IsPaused()) {
      return;
    }

    // 60 FPS hack
    const ticks = this.game.GetFrameCount() + (1 - (this.isaac.GetFrameCount() % 2)) / 2;
    this.lastRenderTime = Time.ticks(ticks);
  }
}
