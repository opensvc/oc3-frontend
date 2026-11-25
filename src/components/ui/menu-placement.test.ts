import { describe, expect, it } from "vitest";
import { menuPlacement } from "./menu-placement";

const box = { left: 0, top: 0, right: 1000, bottom: 800 };
const size = { width: 224, height: 180 };

describe("menuPlacement", () => {
  it("opens below, from the left edge of its button, when it fits", () => {
    expect(menuPlacement({ left: 100, right: 180, top: 100, bottom: 128 }, size, box)).toEqual({
      x: "left",
      y: "below",
    });
  });
  it("opens from the right edge of a button near the right of the panel", () => {
    expect(menuPlacement({ left: 900, right: 980, top: 100, bottom: 128 }, size, box).x).toBe(
      "right",
    );
  });
  it("opens above a button near the bottom, the room above being larger", () => {
    expect(menuPlacement({ left: 100, right: 180, top: 700, bottom: 728 }, size, box).y).toBe(
      "above",
    );
  });
  it("stays below when the room above is not larger", () => {
    expect(
      menuPlacement(
        { left: 100, right: 180, top: 120, bottom: 148 },
        { width: 224, height: 900 },
        box,
      ).y,
    ).toBe("below");
  });
  it("keeps the left edge when the right one would cross the left of the panel", () => {
    expect(
      menuPlacement(
        { left: 50, right: 100, top: 100, bottom: 128 },
        { width: 2000, height: 10 },
        box,
      ).x,
    ).toBe("left");
  });
});
