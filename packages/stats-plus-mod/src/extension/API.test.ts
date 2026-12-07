import type { Mocked } from "~/testing/types/Mocked";
import type { ExtensionRegistry } from "~/extension/ExtensionRegistry";
import { mock } from "vitest-mock-extended";
import { API } from "~/extension/API";
import { createModMockWithEvents } from "~/testing/mocks/createModMockWithEvents";
import { ModCallbackService } from "~/ModCallbackService";

describe("API", () => {
  it("runs every pending registration in one pass when RemoveCallback shrinks the live list.", () => {
    const isaac: Mocked<typeof Isaac> = mock<typeof Isaac>();
    const { mod } = createModMockWithEvents();
    const functions = [vi.fn(), vi.fn(), vi.fn()];
    const live = functions.map((fn) => ({ Function: fn }));
    isaac.GetCallbacks.mockReturnValue(live as never);
    vi.mocked(mod.RemoveCallback).mockImplementation((_id: unknown, fn: unknown) => {
      live.splice(live.findIndex((entry) => entry.Function === fn), 1);
    });

    new API(mod, isaac, new ModCallbackService(mod), mock<ExtensionRegistry>(), vi.fn()).setup();

    functions.forEach((fn) => expect(fn).toHaveBeenCalledTimes(1));
  });
});
