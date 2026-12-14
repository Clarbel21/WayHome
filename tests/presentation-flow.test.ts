import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useStore } from "../src/store";
import { useZone } from "../src/zone/store";
import { usePresenterSession } from "../src/components/presenterSession";
import { useTheatre } from "../src/presentation/theatre";
import {
  useVoicePreferences,
  useVoiceSession,
  prepareStoryPlaces,
  DEFAULT_ROUTE,
} from "../src/presentation/voiceModel";
import {
  usePresentation,
  nextPresentation,
  previousPresentation,
  presentationSlides,
  restartPresentation,
} from "../src/presentation/presentationFlow";
import { stageLines } from "../src/presentation/voiceScript";
import { RING_ANSWER_MS } from "../src/presentation/scriptStory";
import { useCaregiverPopups } from "../src/services/caregiverPopup";
import {
  currentLandmark,
  showingLandmarkPhoto,
} from "../src/presentation/voiceModel";
const core = () => useStore.getState(),
  flow = () => usePresentation.getState();
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-04T08:00:00Z"));
  useStore.setState(useStore.getInitialState());
  useZone.getState().reset();
  usePresenterSession.getState().show(null);
  useTheatre.setState(useTheatre.getInitialState(), true);
  useVoiceSession.setState(useVoiceSession.getInitialState(), true);
  usePresentation.setState(usePresentation.getInitialState(), true);
  prepareStoryPlaces();
  for (const landmark of core().landmarks)
    core().saveLandmark({ ...landmark, approved: true });
  useVoicePreferences.setState({
    routeIds: ["garden", "home"],
    inputMode: "theatre",
    voiceEnabled: true,
  });
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});
function to(id: string) {
  const target = presentationSlides().findIndex((s) => s.id === id);
  expect(target).toBeGreaterThanOrEqual(0);
  while (flow().index < target) {
    if (presentationSlides()[flow().index].id === "sos")
      vi.advanceTimersByTime(3000);
    expect(nextPresentation()).toBe(true);
  }
}
it("follows the stage script: three product slides, four scenes, one closing", () => {
  expect(presentationSlides().map((s) => s.id)).toEqual([
    "promise",
    "approach",
    "innovation",
    "walk",
    "notice",
    "offer",
    "garden",
    "bakery",
    "gate",
    "call",
    "police",
    "arrive",
    "home",
    "closing",
  ]);
  expect(presentationSlides().every((s) => s.body.length < 85)).toBe(true);
  expect(
    presentationSlides()
      .filter((s) => s.layout === "chapter")
      .map((s) => s.eyebrow),
  ).toEqual(["Scene 01", "Scene 02", "Scene 03", "Scene 04"]);
});
it("Momo follows the script and the Guide Home route: garden, bakery, then the blue gate", () => {
  prepareStoryPlaces();
  const spoken: string[] = [];
  const stop = useVoiceSession.subscribe((v, old) => {
    if (v.lineId !== old.lineId && v.line) spoken.push(v.line);
  });
  to("notice");
  expect(useVoiceSession.getState()).toMatchObject({
    phase: "check-in",
    line: stageLines.okay,
  });
  expect(useCaregiverPopups.getState().popups[0]?.title).toBe(
    "Mum may be lost",
  );
  to("offer");
  expect(useVoiceSession.getState().line).toBe(stageLines.dinner);
  to("garden");
  expect(currentLandmark()?.id).toBe("story-garden");
  expect(showingLandmarkPhoto(useVoiceSession.getState())).toBe(true);
  to("bakery");
  expect(currentLandmark()?.id).toBe("story-bakery");
  to("gate");
  const v = useVoiceSession.getState();
  expect(v.line).toBe(stageLines.blueGate);
  expect(showingLandmarkPhoto(v)).toBe(true);
  expect(currentLandmark()?.id).toBe("story-home");
  to("closing");
  stop();
  expect(spoken).toEqual([
    stageLines.okay,
    stageLines.dinner,
    "Go straight to the garden gate.",
    "Turn left toward the bakery.",
    stageLines.blueGate,
    stageLines.police,
  ]);
});
it("the call, police and help are staged on the son's phone without an SOS", () => {
  vi.useFakeTimers();
  to("call");
  expect(useTheatre.getState().call).toBe("ringing");
  expect(useVoiceSession.getState().line).toBe("");
  vi.advanceTimersByTime(RING_ANSWER_MS);
  expect(useTheatre.getState().call).toBe("connected");
  vi.useRealTimers();
  to("police");
  expect(useTheatre.getState().call).toBe("police");
  expect(useVoiceSession.getState().line).toBe(stageLines.police);
  expect(core().alerts[0].title).toContain("Police called");
  to("arrive");
  expect(useTheatre.getState().call).toBe("none");
  to("closing");
  expect(core().incident).toBeNull();
  expect(core().mode).toBe("NORMAL");
});
it("reviewing earlier slides never replays a cue; restart returns to the opening", () => {
  to("offer");
  const lineId = useVoiceSession.getState().lineId;
  previousPresentation();
  expect(flow().index).toBe(
    presentationSlides().findIndex((s) => s.id === "notice"),
  );
  expect(useVoiceSession.getState().lineId).toBe(lineId);
  expect(nextPresentation()).toBe(true);
  expect(useVoiceSession.getState().lineId).toBe(lineId);
  expect(restartPresentation()).toBe(true);
  expect(flow().index).toBe(0);
});
it("an unexpected SOS cannot be reset or hidden by advancing the deck", () => {
  to("innovation");
  core().event("SOS");
  const incident = core().incident;
  expect(nextPresentation()).toBe(false);
  expect(restartPresentation()).toBe(false);
  expect(core().incident).toEqual(incident);
});
it("updated demo directions require fresh approval while caregiver directions stay intact", () => {
  prepareStoryPlaces();
  const garden = core().landmarks.find((l) => l.id === "story-garden")!;
  const bakery = core().landmarks.find((l) => l.id === "story-bakery")!;
  core().saveLandmark({
    ...garden,
    approved: true,
    instruction: "Walk toward the green garden gate.",
  });
  core().saveLandmark({
    ...bakery,
    approved: true,
    instruction: "Walk past the bench.",
  });
  prepareStoryPlaces();
  const revised = core().landmarks.find((l) => l.id === garden.id)!;
  expect(revised.instruction).toBe("Go straight to the garden gate.");
  expect(revised.approved).toBe(false);
  expect(core().landmarks.find((l) => l.id === bakery.id)).toMatchObject({
    instruction: "Walk past the bench.",
    approved: true,
  });
  core().saveLandmark({ ...revised, approved: true });
  prepareStoryPlaces();
  expect(core().landmarks.find((l) => l.id === garden.id)?.approved).toBe(true);
});

it("the fixed script runs and repeats without approving or changing caregiver landmarks", () => {
  for (const landmark of core().landmarks)
    core().saveLandmark({ ...landmark, approved: false });
  const before = core().landmarks;
  to("closing");
  expect(core().landmarks).toEqual(before);
  expect(core().incident).toBeNull();
  expect(restartPresentation()).toBe(true);
  to("closing");
  expect(
    core()
      .landmarks.filter((l) => l.id.startsWith("story-"))
      .every((l) => !l.approved),
  ).toBe(true);
});
