/** Presentation rules, not a medical model or probability of disorientation. */
export type Provenance = "live" | "recorded" | "simulated";
export type Reading<T> = {
  value: T;
  at: number;
  quality: number;
  provenance: Provenance;
};
export interface SensorFrame {
  movement?: Reading<{ stopStarts: number; turns: number }>;
  route?: Reading<{ backtracks: number; noProgressSeconds: number }>;
  pulse?: Reading<{
    bpm: number;
    baselineBpm: number;
    activity: "rest" | "walking";
  }>;
}
export const SCORE_RULES = {
  threshold: 60,
  persistenceMs: 8_000,
  freshMs: 15_000,
  cooldownMs: 60_000,
  minimumQuality: 0.6,
} as const;
export type Contribution = {
  key: keyof SensorFrame;
  label: string;
  points: number;
  maximum: number;
  usable: boolean;
  provenance: Provenance | null;
  explanation: string;
};
export interface Assessment {
  score: number;
  quality: "usable" | "limited" | "unavailable";
  candidate: boolean;
  contributions: Contribution[];
  reasons: string[];
}
function valid(r: Reading<unknown> | undefined, now: number) {
  return (
    !!r &&
    Number.isFinite(r.at) &&
    r.at <= now &&
    now - r.at <= SCORE_RULES.freshMs &&
    Number.isFinite(r.quality) &&
    r.quality >= SCORE_RULES.minimumQuality &&
    r.quality <= 1 &&
    ["live", "recorded", "simulated"].includes(r.provenance)
  );
}
const count = (v: number) => Number.isFinite(v) && v >= 0;
export function assessFrame(frame: SensorFrame, now: number): Assessment {
  const movement = frame.movement,
    route = frame.route,
    pulse = frame.pulse;
  const m =
    valid(movement, now) &&
    count(movement!.value.stopStarts) &&
    count(movement!.value.turns);
  const r =
    valid(route, now) &&
    count(route!.value.backtracks) &&
    count(route!.value.noProgressSeconds);
  const p =
    valid(pulse, now) &&
    Number.isFinite(pulse!.value.bpm) &&
    pulse!.value.bpm >= 30 &&
    pulse!.value.bpm <= 220 &&
    Number.isFinite(pulse!.value.baselineBpm) &&
    pulse!.value.baselineBpm >= 30 &&
    pulse!.value.baselineBpm <= 220 &&
    ["rest", "walking"].includes(pulse!.value.activity);
  const movementPoints = m
    ? Math.min(
        35,
        (movement!.value.stopStarts >= 2 ? 20 : 0) +
          (movement!.value.turns >= 3 ? 15 : 0),
      )
    : 0;
  const routePoints = r
    ? Math.min(
        50,
        (route!.value.backtracks >= 2
          ? 35
          : route!.value.backtracks >= 1
            ? 15
            : 0) + (route!.value.noProgressSeconds >= 30 ? 15 : 0),
      )
    : 0;
  const pulsePoints =
    p &&
    pulse!.value.bpm - pulse!.value.baselineBpm >=
      (pulse!.value.activity === "walking" ? 30 : 20)
      ? 15
      : 0;
  const contributions: Contribution[] = [
    {
      key: "route",
      label: "Route",
      points: routePoints,
      maximum: 50,
      usable: r,
      provenance: route?.provenance ?? null,
      explanation: !r
        ? "Route reading unavailable or unreliable"
        : routePoints
          ? "Backtracking or little route progress"
          : "Route progress within the example rule",
    },
    {
      key: "movement",
      label: "Movement",
      points: movementPoints,
      maximum: 35,
      usable: m,
      provenance: movement?.provenance ?? null,
      explanation: !m
        ? "Movement reading unavailable or unreliable"
        : movementPoints
          ? "Repeated pauses or changes in movement"
          : "Ordinary movement in this example",
    },
    {
      key: "pulse",
      label: "Pulse",
      points: pulsePoints,
      maximum: 15,
      usable: p,
      provenance: pulse?.provenance ?? null,
      explanation: !p
        ? "Pulse reading unavailable or unreliable"
        : pulsePoints
          ? "Pulse above the example activity baseline"
          : "Pulse considered alongside activity",
    },
  ];
  const usable = contributions.filter((c) => c.usable).length,
    score = movementPoints + routePoints + pulsePoints;
  return {
    score,
    quality: usable >= 2 ? "usable" : usable ? "limited" : "unavailable",
    candidate:
      score >= SCORE_RULES.threshold &&
      r &&
      m &&
      routePoints >= 30 &&
      movementPoints >= 20,
    contributions,
    reasons: contributions
      .filter((c) => c.usable && c.points > 0)
      .map((c) => c.explanation),
  };
}
