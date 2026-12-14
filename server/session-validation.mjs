const fail = (status, message) => Object.assign(new Error(message), { status });
const short = (s, max = 160) =>
  typeof s === "string" && s.length > 0 && s.length <= max;
export function currentCall(s) {
  return (
    !!s.call &&
    (s.call.kind === "script"
      ? !s.incident.active && s.slide.id === "call"
      : s.call.incidentKey === s.incident.key && s.incident.active)
  );
}
export function validateProjection(p) {
  if (
    !p ||
    typeof p !== "object" ||
    !p.slide ||
    !short(p.slide.id) ||
    !short(p.slide.title) ||
    !Number.isInteger(p.slide.index) ||
    !Number.isInteger(p.slide.total) ||
    p.slide.total < 1 ||
    p.slide.total > 100 ||
    p.slide.index < 0 ||
    p.slide.index >= p.slide.total ||
    !p.incident ||
    typeof p.incident.active !== "boolean" ||
    !(p.incident.key === null || short(p.incident.key)) ||
    (p.incident.active && !p.incident.key) ||
    !(
      p.call === null ||
      (short(p.call?.id) &&
        short(p.call?.incidentKey) &&
        ((p.call.kind === "script" &&
          !p.incident.active &&
          p.slide.id === "call") ||
          (p.call.kind === undefined &&
            p.call.incidentKey === p.incident.key &&
            p.incident.active)))
    )
  )
    throw fail(400, "Invalid presentation update.");
  return {
    slide: {
      id: p.slide.id,
      title: p.slide.title,
      index: p.slide.index,
      total: p.slide.total,
    },
    incident: { key: p.incident.key, active: p.incident.active },
    call: p.call
      ? {
          id: p.call.id,
          incidentKey: p.call.incidentKey,
          ...(p.call.kind === "script" ? { kind: "script" } : {}),
        }
      : null,
  };
}
