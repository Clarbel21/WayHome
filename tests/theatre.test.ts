import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useStore } from "../src/store";
import { useZone } from "../src/zone/store";
import { usePresenterSession } from "../src/components/presenterSession";
import {
  useVoiceSession,
  useVoicePreferences,
  landmarkLoaded,
} from "../src/presentation/voiceModel";
import {
  useTheatre,
  startTheatre,
  advanceTheatre,
  stopTheatre,
  resumeSOSTheatre,
} from "../src/presentation/theatre";
const core = () => useStore.getState();
const voice = () => useVoiceSession.getState();
const theatre = () => useTheatre.getState();
beforeEach(() => {
  vi.useFakeTimers();
  useStore.setState(useStore.getInitialState());
  useZone.getState().reset();
  usePresenterSession.getState().show(null);
  useVoiceSession.setState(useVoiceSession.getInitialState(), true);
  useTheatre.setState(useTheatre.getInitialState(), true);
  useVoicePreferences.setState({
    inputMode: "theatre",
    voiceEnabled: true,
    routeIds: ["garden", "home"],
  });
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});
it("companionship is a four-cue conversation and never writes pulse/health or SOS data", () => {
  const readings = core().signals;
  expect(startTheatre("companionship")).toBe(true);
  advanceTheatre();
  expect(voice().line).toContain("How has your afternoon");
  advanceTheatre();
  expect(voice().line).toContain("heartbeat is looking steady");
  advanceTheatre();
  advanceTheatre();
  expect(theatre().complete).toBe(true);
  expect(core().incident).toBeNull();
  expect(core().signals).toEqual(readings);
  expect(core().mode).toBe("NORMAL");
});
it("outside-zone cues are distinct from SOS, and caregiver-call cues remain simulated", () => {
  startTheatre("help");
  advanceTheatre();
  expect(useZone.getState().distanceM).toBeGreaterThan(
    useZone.getState().radiusM,
  );
  expect(core().incident).toBeNull();
  expect(core().mode).toBe("CHECK_IN");
  advanceTheatre();
  expect(core().incident).toBeNull();
  advanceTheatre();
  expect(core().incident?.stage).toBe("active");
  expect(theatre().call).toBe("ringing");
  advanceTheatre();
  expect(theatre().call).toBe("connected");
  expect(core().incident?.stage).toBe("active");
});
it("a physical SOS at its staged cue is adopted without adding a duplicate SOS", () => {
  startTheatre("help");
  advanceTheatre();
  advanceTheatre();
  core().event("SOS");
  advanceTheatre();
  expect(core().alerts.filter((a) => a.emergency?.kind === "sos")).toHaveLength(
    1,
  );
  expect(theatre().incident?.id).toBe(core().incident?.id);
});
it("Space cues never confirm an unloaded picture or resolve SOS at the last place", () => {
  startTheatre("help");
  for (let i = 0; i < 4; i++) advanceTheatre();
  const cue = theatre().cue;
  expect(advanceTheatre()).toBe(false);
  expect(theatre().cue).toBe(cue);
  landmarkLoaded(voice().photoEpoch);
  advanceTheatre();
  advanceTheatre();
  landmarkLoaded(voice().photoEpoch);
  advanceTheatre();
  advanceTheatre();
  expect(theatre().complete).toBe(true);
  expect(core().incident?.stage).toBe("active");
});
it("a newer SOS interrupts the script instead of accepting old queued confirmations", () => {
  startTheatre("help");
  for (let i = 0; i < 4; i++) advanceTheatre();
  core().event("SOS");
  expect(advanceTheatre()).toBe(false);
  expect(theatre().error).toContain("new SOS");
});
it("ending or starting a performance never resets an unresolved incident", () => {
  startTheatre("help");
  for (let i = 0; i < 4; i++) advanceTheatre();
  const incident = core().incident;
  stopTheatre();
  expect(core().incident).toEqual(incident);
  expect(startTheatre("companionship")).toBe(false);
});

it("a presenter can accompany an existing SOS without creating a new incident", () => {
  core().event("SOS");
  const before = core().incident;
  expect(resumeSOSTheatre()).toBe(true);
  expect(core().incident).toEqual(before);
  expect(theatre().cue).toBe(3);
  expect(core().alerts.filter((a) => a.emergency?.kind === "sos")).toHaveLength(
    1,
  );
});

it("boundary beeps precede speech, and leaving the scene cancels the queued line", () => {
  startTheatre("help");
  advanceTheatre();
  expect(voice().line).toBe("");
  vi.advanceTimersByTime(850);
  expect(voice().line).toContain("beyond your familiar area");
  stopTheatre();
  // End this fixture without clearing an SOS; none has been sent.
  useStore.setState(useStore.getInitialState());
  useZone.getState().reset();
  startTheatre("help");
  advanceTheatre();
  stopTheatre();
  const line = voice().line;
  vi.advanceTimersByTime(1000);
  expect(voice().line).toBe(line);
});
