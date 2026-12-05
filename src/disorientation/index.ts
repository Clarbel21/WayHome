// Follow Clarine's WayHome next plan: the watch reports; the website decides.
import { resetListeners, useStore } from "../store";
import { useZone } from "../zone/store";
import { assessFrame, SCORE_RULES, type SensorFrame } from "./scoring";
import { emptyDetectionState, useDisorientation } from "./state";
let unsubscribe: (() => void) | null = null;
let replayTimer: ReturnType<typeof setInterval> | null = null;
export function stopReplay() {
  if (replayTimer !== null) clearInterval(replayTimer);
  replayTimer = null;
  useDisorientation.setState({ replay: null });
}
export function resetDisorientation() {
  stopReplay();
  useDisorientation.setState(emptyDetectionState());
}
/** Track answers without editing the safety store or duplicating its okay alert. */
export function installDisorientation() {
  if (unsubscribe) return;
  resetListeners.add(resetDisorientation);
  unsubscribe = useStore.subscribe((next, prev) => {
    const episode = useDisorientation.getState().episode;
    if (next.mode === "EMERGENCY_SIMULATED" && prev.mode !== next.mode)
      stopReplay();
    if (!episode) return;
    if (
      !episode.checkInId &&
      prev.queuedCheckIn !== null &&
      next.queuedCheckIn === null &&
      next.checkIn?.stage === "question"
    ) {
      useDisorientation.setState({
        episode: {
          ...episode,
          checkInId: next.checkIn.id,
          outcome:
            "Check-in delivered after reconnection. Waiting for a reply.",
        },
      });
      return;
    }
    const answer = next.checkIn;
    if (
      !answer ||
      answer.id !== episode.checkInId ||
      !answer.respondedAt ||
      (answer.respondedAt === prev.checkIn?.respondedAt &&
        answer.response === prev.checkIn?.response)
    )
      return;
    const text =
      answer.source === "caregiver"
        ? "Caregiver reviewed the check-in"
        : answer.response === "okay"
          ? "Wearer answered: I'm okay"
          : "Wearer asked for help";
    useDisorientation.setState({ episode: { ...episode, answer: text } });
    if (answer.response === "help")
      next.notifyCaregiver(
        "Wearer asked for help after the disorientation check-in · Demo",
      );
  });
}
export function disposeDisorientation() {
  unsubscribe?.();
  unsubscribe = null;
  resetListeners.delete(resetDisorientation);
  stopReplay();
}
function reportDetection(source: string, now = Date.now()) {
  installDisorientation();
  const s = useStore.getState(),
    z = useZone.getState(),
    previous = useDisorientation.getState();
  if (previous.lastDetectedAt !== null && now - previous.lastDetectedAt < 1_500)
    return false;
  const emergency =
    s.mode === "EMERGENCY_SIMULATED" ||
    !!(s.incident && s.incident.stage !== "resolved");
  const guiding =
    s.mode === "GUIDED_RETURN" ||
    (s.mode === "REORIENTATION" && !!s.missedLandmark);
  const pendingFamily =
    !!s.familyRequest && s.familyRequest.status !== "responded";
  const pendingCheckIn =
    s.mode === "CHECK_IN" &&
    !!s.checkIn &&
    ["question", "help_options", "unresolved"].includes(s.checkIn.stage);
  let outcome: string,
    checkInId: string | null = null;
  if (emergency) outcome = "SOS remains the priority. Caregiver informed.";
  else if (guiding) outcome = "Current guidance continues. Caregiver informed.";
  else if (pendingFamily)
    outcome = "Existing family assistance continues. Caregiver informed.";
  else if (pendingCheckIn) {
    outcome = "Existing check-in continues. Caregiver informed.";
    checkInId = s.checkIn!.id;
  } else if (z.distanceM > z.radiusM) {
    z.acceptGuide();
    s.chooseAssistance("home");
    if (useStore.getState().mode === "GUIDED_RETURN")
      outcome = "Guide Home started. Caregiver informed.";
    else {
      useZone.setState({
        guideStartM: z.guideStartM,
        prompt: z.prompt,
        reaskAt: z.reaskAt,
        wanderTo: z.wanderTo,
        phase: z.phase,
      });
      outcome = "Guidance needs device or safety review. Caregiver informed.";
    }
  } else {
    s.event("CHECK");
    checkInId = useStore.getState().checkIn?.id ?? null;
    outcome = !s.connected
      ? "Watch offline. Check-in queued; caregiver informed."
      : useStore.getState().mode === "CHECK_IN"
        ? "How are you feeling? Check-in sent."
        : "Existing safety support remains active. Caregiver informed.";
  }
  useDisorientation.setState({
    episode: {
      id: crypto.randomUUID(),
      at: now,
      source,
      outcome,
      checkInId,
      answer: null,
      zone: z.distanceM > z.radiusM ? "outside" : "inside",
    },
    lastDetectedAt: now,
  });
  useStore
    .getState()
    .notifyCaregiver(
      `Possible disorientation · ${source} · Demo — ${outcome}`,
      true,
    );
  return true;
}
/** Existing BLE contract: source 0 = button, source 1 = shake. */
export function handleDisorientation(source: number): void {
  if (source !== 0 && source !== 1) return;
  reportDetection(
    source === 0 ? "watch button trigger" : "watch shake trigger",
  );
}
export function reportDemoTrigger() {
  return reportDetection("presenter cue");
}
export function submitSensorFrame(frame: SensorFrame, now = Date.now()) {
  installDisorientation();
  const current = useDisorientation.getState();
  if (
    !Number.isFinite(now) ||
    (current.lastFrameAt !== null && now <= current.lastFrameAt)
  )
    return;
  const assessment = assessFrame(frame, now);
  const gap =
    current.lastFrameAt === null ||
    now - current.lastFrameAt > SCORE_RULES.freshMs;
  const highSince = assessment.candidate
    ? ((!gap ? current.highSince : null) ?? now)
    : null;
  useDisorientation.setState({
    assessment,
    frame,
    highSince,
    lastFrameAt: now,
    candidateLatched: assessment.candidate ? current.candidateLatched : false,
  });
  if (
    highSince !== null &&
    !current.candidateLatched &&
    now - highSince >= SCORE_RULES.persistenceMs &&
    (current.lastDetectedAt === null ||
      now - current.lastDetectedAt >= SCORE_RULES.cooldownMs)
  ) {
    const origins = new Set(
      assessment.contributions.filter((c) => c.usable).map((c) => c.provenance),
    );
    const reported = reportDetection(
      origins.size === 1 && origins.has("simulated")
        ? "scripted sensor pattern"
        : "sensor pattern",
      now,
    );
    if (reported) useDisorientation.setState({ candidateLatched: true });
  }
}
export type ReplayScenario = "ordinary" | "rest" | "disorientation";
export function replayFrame(
  scenario: ReplayScenario,
  second: number,
  now: number,
): SensorFrame {
  const reading = <T>(value: T) => ({
    value,
    at: now,
    quality: 0.95,
    provenance: "simulated" as const,
  });
  const concerned = scenario === "disorientation" && second >= 3;
  return {
    movement: reading({
      stopStarts: concerned
        ? second >= 6
          ? 3
          : 1
        : scenario === "rest"
          ? 1
          : 0,
      turns: concerned ? (second >= 6 ? 4 : 2) : 1,
    }),
    route: reading({
      backtracks: concerned ? (second >= 6 ? 2 : 1) : 0,
      noProgressSeconds: concerned
        ? second >= 6
          ? 20
          : 10
        : scenario === "rest"
          ? 45
          : 0,
    }),
    pulse: reading({
      bpm: concerned
        ? second >= 6
          ? 134
          : 112
        : scenario === "rest"
          ? 76
          : 105,
      baselineBpm: 96,
      activity: "walking" as const,
    }),
  };
}
export function startReplay(scenario: ReplayScenario) {
  const s = useStore.getState();
  if (
    s.mode === "EMERGENCY_SIMULATED" ||
    (s.incident && s.incident.stage !== "resolved")
  )
    return;
  stopReplay();
  useDisorientation.setState({
    highSince: null,
    lastFrameAt: null,
    replay: scenario,
    replaySecond: 0,
  });
  submitSensorFrame(replayFrame(scenario, 0, Date.now()));
  let second = 0;
  replayTimer = setInterval(() => {
    second++;
    useDisorientation.setState({ replaySecond: second });
    submitSensorFrame(replayFrame(scenario, second, Date.now()));
    if (second >= 16) stopReplay();
  }, 1_000);
}
if (import.meta.hot) import.meta.hot.dispose(disposeDisorientation);
