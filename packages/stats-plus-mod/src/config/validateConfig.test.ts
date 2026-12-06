import { validateProviderState } from "~/config/validateConfig";

describe("validateProviderState", () => {
  it("returns unchanged provider state if it is valid.", () => {
    const providerState = {
      state: [
        { state: { foo: "bar" }, ref: { addon: "some-addon-id", id: "some-state-id" } },
        { state: { hello: "world" }, ref: { addon: "some-addon-id", id: "some-state-id" } },
      ],
    };

    expect(validateProviderState(providerState)).toEqual(providerState);
  });

  it.each([
    undefined,
    0,
    "abc",
    [],
    {},
  ])("returns an empty provider state if the given one is invalid.", (providerState) => {
    expect(validateProviderState(providerState)).toEqual({ state: [] });
  });

  it("filters state entries that are not an object.", () => {
    expect(validateProviderState({ state: [123] })).toEqual({ state: [] });
  });

  it("filters state entries that have an invalid extension ref.", () => {
    expect(validateProviderState({ state: [{ state: {}, ref: 123 }] })).toEqual({ state: [] });
  });

  it("filters state entries that have state that is not an object literal.", () => {
    const ref = { addon: "some-addon-id", id: "some-state-id" };
    expect(validateProviderState({ state: [{ state: 123, ref }, { state: [], ref }] })).toEqual({ state: [] });
  });
});
