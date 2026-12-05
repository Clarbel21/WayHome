export interface CordPoint {
  x: number;
  y: number;
}

/** Static equilibrium shape, in downward-positive screen coordinates.
 * y = -a cosh((x-b)/a) + c. Tension is chosen so each span still pulls
 * upward on the pendant instead of dipping below its attachment point.
 */
export function hangingCord(
  from: CordPoint,
  to: CordPoint,
  steps = 48,
): CordPoint[] {
  const span = to.x - from.x;
  if (span < 0.01) return [from, to];
  const rise = to.y - from.y;
  const a = Math.max(
    span * 1.4,
    (span * span) / (1.35 * Math.max(24, Math.abs(rise))),
  );
  const mid = (from.x + to.x) / 2;
  const b = mid - a * Math.asinh(-rise / (2 * a * Math.sinh(span / (2 * a))));
  const c = from.y + a * Math.cosh((from.x - b) / a);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const x = from.x + (span * i) / steps;
    return { x, y: -a * Math.cosh((x - b) / a) + c };
  });
}

export function cordPath(points: CordPoint[]) {
  return points
    .map((p, i) => `${i ? "L" : "M"} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
    .join(" ");
}
