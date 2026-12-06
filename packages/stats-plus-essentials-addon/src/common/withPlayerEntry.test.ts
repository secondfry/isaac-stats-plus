import { withPlayerEntry } from "~/common/withPlayerEntry";

describe("withPlayerEntry", () => {
  it("fills the gap below a player that mounts before the previous ones.", () => {
    const list = withPlayerEntry([1.5], 3, 2, () => 1);

    expect(list).toEqual([1.5, 1, 1, 2]);
    expect(Object.keys(list)).toHaveLength(4);
  });

  it("replaces an existing entry without touching the source list.", () => {
    const source = [1, 2];
    expect(withPlayerEntry(source, 0, 3, () => 1)).toEqual([3, 2]);
    expect(source).toEqual([1, 2]);
  });
});
