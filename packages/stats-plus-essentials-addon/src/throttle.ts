const MS_PER_FRAME = 1000 / 30;

/** Leading-edge throttle in game frames: a call runs only if `intervalMs` passed since the last call that ran; dropped calls are lost. */
export function throttle<TArgs extends unknown[]>(
  intervalMs: number,
  fn: (...args: TArgs) => void,
): (...args: TArgs) => void {
  let lastRunFrame = -Infinity;

  return (...args) => {
    const frame = Game().GetFrameCount();
    if ((frame - lastRunFrame) * MS_PER_FRAME < intervalMs) {
      return;
    }

    lastRunFrame = frame;
    fn(...args);
  };
}
