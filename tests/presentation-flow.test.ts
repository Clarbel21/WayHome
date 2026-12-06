import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useStore } from "../src/store";
import { useZone } from "../src/zone/store";
import { usePresenterSession } from "../src/components/presenterSession";
import { useTheatre } from "../src/presentation/theatre";
import {
  useVoicePreferences,
  useVoiceSession,
  landmarkLoaded,
  prepareStoryPlaces,
  DEFAULT_ROUTE,
} from "../src/presentation/voiceModel";
import {
  usePresentation,
  nextPresentation,
  previousPresentation,
  presentationSlides,
  restartPresentation,
  retryPresentationRoute,
} from "../src/presentation/presentationFlow";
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
it("three brief product slides and three scenarios form a sixteen-slide default path", () => {
  to("innovation");
  expect(core().alerts).toHaveLength(0);
  expect(presentationSlides().length + 2).toBe(16);
  expect(
    presentationSlides()
      .slice(0, 3)
      .every((s) => s.layout === "overview" && s.body.length < 85),
  ).toBe(true);
  expect(
    presentationSlides()
      .filter((s) => s.layout === "chapter")
      .map((s) => s.id),
  ).toEqual(["company-ready", "walk", "question"]);
  to("company-ready");
  expect(useTheatre.getState().scenario).toBe("companionship");
  to("walk");
  expect(useTheatre.getState().scenario).toBe("help");
  expect(core().incident).toBeNull();
  to("question");
  expect(core().incident).toBeNull();
  to("sos");
  expect(core().incident?.stage).toBe("active");
});
it("every pictured place must load and be recognized, arrival advances, and the ending retains SOS", () => {
  to("place-garden");
  expect(nextPresentation()).toBe(false);
  landmarkLoaded(useVoiceSession.getState().photoEpoch);
  expect(nextPresentation()).toBe(true);
  expect(useVoiceSession.getState().line).toContain("when you arrive");
  expect(nextPresentation()).toBe(true);
  landmarkLoaded(useVoiceSession.getState().photoEpoch);
  expect(nextPresentation()).toBe(true);
  expect(nextPresentation()).toBe(true);
  expect(presentationSlides()[flow().index].id).toBe("closing");
  expect(core().incident?.stage).toBe("active");
  expect(core().position).toBe(0);
});
it("the staged call waits three seconds and cannot be rushed by Space", () => {
  to("sos");
  expect(nextPresentation()).toBe(false);
  vi.advanceTimersByTime(2999);
  expect(nextPresentation()).toBe(false);
  vi.advanceTimersByTime(1);
  expect(nextPresentation()).toBe(true);
  expect(useTheatre.getState().call).toBe("connected");
  expect(core().incident?.stage).toBe("active");
});
it("reviewing earlier slides never reexecutes SOS or rewinds the watch", () => {
  to("sos");
  const incident = core().incident;
  previousPresentation();
  expect(nextPresentation()).toBe(true);
  expect(core().incident).toEqual(incident);
  expect(core().alerts.filter((a) => a.emergency?.kind === "sos")).toHaveLength(
    1,
  );
});
it("a hold at the SOS cue is adopted once; a newer SOS later interrupts progression", () => {
  to("question");
  core().event("SOS");
  expect(nextPresentation()).toBe(true);
  expect(core().alerts.filter((a) => a.emergency?.kind === "sos")).toHaveLength(
    1,
  );
  core().event("SOS");
  expect(nextPresentation()).toBe(false);
  expect(flow().message).toContain("SOS");
});
it("an unexpected SOS cannot be reset or hidden by advancing the deck", () => {
  to("innovation");
  core().event("SOS");
  const incident = core().incident;
  expect(nextPresentation()).toBe(false);
  expect(restartPresentation()).toBe(false);
  expect(core().incident).toEqual(incident);
});
it("the route is frozen at presentation start without silently approving or skipping places", () => {
  nextPresentation();
  useVoicePreferences.setState({ routeIds: ["garden"] });
  to("sos");
  expect(useVoiceSession.getState().route.map((s) => s.id)).toEqual([
    "garden",
    "home",
  ]);
  const garden = core().landmarks.find((l) => l.id === "garden")!;
  core().saveLandmark({ ...garden, approved: false });
  vi.advanceTimersByTime(3000);
  expect(nextPresentation()).toBe(true);
  expect(useVoiceSession.getState().phase).toBe("waiting");
  expect(nextPresentation()).toBe(false);
});
it("new photo landmarks start unapproved and never inherit illustrated fixture approvals", () => {
  prepareStoryPlaces();
  useVoicePreferences.setState({ routeIds: DEFAULT_ROUTE });
  expect(
    DEFAULT_ROUTE.every(
      (id) => core().landmarks.find((l) => l.id === id)?.approved === false,
    ),
  ).toBe(true);
  to("sos");
  vi.advanceTimersByTime(3000);
  expect(nextPresentation()).toBe(true);
  expect(nextPresentation()).toBe(false);
  expect(useVoiceSession.getState().phase).toBe("waiting");
  expect(core().incident?.stage).toBe("active");
});

it("retries the first photo on the same slide after route review and requires it to load", () => {
  prepareStoryPlaces();
  useVoicePreferences.setState({ routeIds: DEFAULT_ROUTE });
  to("place-story-garden");
  const incident = core().incident;
  const firstPhoto = flow().index;
  expect(retryPresentationRoute()).toBe(false);
  expect(flow().index).toBe(firstPhoto);
  for (const id of DEFAULT_ROUTE) {
    const place = core().landmarks.find((landmark) => landmark.id === id)!;
    core().saveLandmark({ ...place, approved: true });
  }
  expect(retryPresentationRoute()).toBe(true);
  expect(flow().index).toBe(firstPhoto);
  expect(nextPresentation()).toBe(false);
  landmarkLoaded(useVoiceSession.getState().photoEpoch);
  expect(nextPresentation()).toBe(true);
  expect(presentationSlides()[flow().index].id).toBe("direction-story-garden");
  expect(useVoiceSession.getState().line).toBe("Go straight to the garden gate.");
  expect(core().incident).toEqual(incident);
});

it("a paused later landmark resumes that stop without repeating the caregiver call", () => {
  to("place-garden");
  landmarkLoaded(useVoiceSession.getState().photoEpoch);
  to("place-home");
  landmarkLoaded(useVoiceSession.getState().photoEpoch);
  to("direction-home");
  useVoiceSession.setState({ phase: "waiting", photoReady: false });
  expect(nextPresentation()).toBe(false);
  expect(retryPresentationRoute()).toBe(true);
  expect(presentationSlides()[flow().index].id).toBe("place-home");
  expect(useVoiceSession.getState().confirmed).toEqual(["garden"]);
  expect(core().alerts.filter((a) => a.emergency?.kind === "sos")).toHaveLength(1);
});

it("updated demo directions require fresh approval while caregiver directions stay intact", () => {
  prepareStoryPlaces();
  const garden = core().landmarks.find((l) => l.id === "story-garden")!;
  const bakery = core().landmarks.find((l) => l.id === "story-bakery")!;
  core().saveLandmark({ ...garden, approved: true, instruction: "Walk toward the green garden gate." });
  core().saveLandmark({ ...bakery, approved: true, instruction: "Walk past the bench." });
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
