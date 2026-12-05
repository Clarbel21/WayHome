import { describe, expect, it } from "vitest";
import { hangingCord } from "../src/presentation/necklace";

describe("hanging pendant cord", () => {
  it.each([
    [620, 230],
    [50, 300],
    [900, 180],
  ])("joins the anchors and sags below the chord (%s, %s)", (width, drop) => {
    const points = hangingCord({ x: 0, y: 0 }, { x: width, y: drop });
    expect(points[0].y).toBeCloseTo(0, 8);
    expect(points.at(-1)!.y).toBeCloseTo(drop, 8);
    expect(points[24].y).toBeGreaterThan(drop / 2);
    // The loaded end is still below the preceding segment: its tension
    // therefore supports the pendant instead of pulling it downward.
    expect(points.at(-1)!.y).toBeGreaterThan(points.at(-2)!.y);
    expect(
      points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)),
    ).toBe(true);
  });
  it("balances the two spans symmetrically", () => {
    const left = hangingCord({ x: 0, y: 0 }, { x: 500, y: 240 });
    const right = hangingCord({ x: 700, y: 240 }, { x: 1200, y: 0 });
    left.forEach((p, i) => expect(p.y).toBeCloseTo(right.at(-1 - i)!.y, 8));
  });
});
