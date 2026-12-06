import { Computable } from "~/extension/middleware";

describe("Computable", () => {
  it("runs by ascending priority, equal priorities in registration order.", () => {
    const computable = new Computable();
    const priorities = [0, 0, -1, 0, 1, 0, -1, 0];

    priorities.forEach((priority, index) => {
      computable.register({
        ref: { addon: "test", id: `m${index}` },
        middleware: {
          id: `m${index}`,
          priority,
          intercept: (ctx: any) => ctx.updateWith([...ctx.current, index]),
        } as any,
      });
    });

    expect(computable.compute([], [])).toEqual([2, 6, 0, 1, 3, 5, 7, 4]);
  });
});
