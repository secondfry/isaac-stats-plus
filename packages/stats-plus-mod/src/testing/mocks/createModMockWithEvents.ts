import type { Mocked } from "~/testing/types/Mocked";
import { mock } from "vitest-mock-extended";

type Listener = (...args: unknown[]) => unknown;

export interface ModMockWithEvents {
  mod: Mocked<Mod>;
  fire(event: keyof AddCallbackParameters, ...args: unknown[]): void;
}

/** A Mod mock whose AddCallback/RemoveCallback really (un)register, so tests can fire callbacks. */
export function createModMockWithEvents(): ModMockWithEvents {
  const mod = mock<Mod>();
  const listeners = new Map<unknown, Set<Listener>>();

  mod.AddCallback.mockImplementation((event, ...args) => {
    const set = listeners.get(event) ?? new Set();
    set.add(args[0] as Listener);
    listeners.set(event, set);
  });

  mod.RemoveCallback.mockImplementation((event, callback) => {
    listeners.get(event)?.delete(callback as Listener);
  });

  return {
    mod,
    fire: (event, ...args) => listeners.get(event)?.forEach((listener) => listener(...args)),
  };
}
