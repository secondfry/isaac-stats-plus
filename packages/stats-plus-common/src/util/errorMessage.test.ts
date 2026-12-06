import { errorMessage } from "~/util/errorMessage";

describe("errorMessage", () => {
  const encode = (value: unknown): string => JSON.stringify(value);

  it("reads an Error's message.", () => {
    expect(errorMessage(new Error("boom"), encode)).toBe("boom");
  });

  it("returns a thrown string as is.", () => {
    expect(errorMessage("main.lua:1: boom", encode)).toBe("main.lua:1: boom");
  });

  it("encodes any other thrown value.", () => {
    expect(errorMessage({ code: 1 }, encode)).toBe("{\"code\":1}");
  });
});
