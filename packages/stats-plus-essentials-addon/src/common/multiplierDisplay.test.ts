import * as tstl from "typescript-to-lua";
import * as fs from "node:fs";
import * as path from "node:path";

// The API calls display callbacks as `this: void` (no Lua self); a self-taking function there gets nil as its value.
describe("multiplierDisplay compiled to Lua", () => {
  const source = fs.readFileSync(path.join(__dirname, "multiplierDisplay.ts"), "utf8");
  const lua = tstl.transpileString(source, { luaTarget: tstl.LuaTarget.Lua53, noHeader: true }).file?.lua ?? "";

  it("formatMultiplier takes the value as its first argument", () => {
    expect(lua).toContain("function ____exports.formatMultiplier(multiplier)");
  });

  it.each(["compute = function(prev, next)", "isPositive = function(multiplier)", "format = function(multiplier)"])(
    "multiplierChange has no self parameter: %s",
    (signature) => {
      expect(lua).toContain(signature);
    },
  );
});
