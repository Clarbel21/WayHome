import { canAdvancePresentation } from "./presentationGuard";
import { create } from "zustand";
import { useStore } from "../store";
import { useZone } from "../zone/store";
import {
  currentLandmark,
  retrySupportLandmark,
  useVoicePreferences,
  useVoiceSession,
} from "./voiceModel";
import {
  startTheatre,
  advanceTheatre,
  stopTheatre,
  useTheatre,
} from "./theatre";

export interface PresentationSlide {
  id: string;
  title: [string, string];
  body: string;
  action: "none" | "companionship" | "help" | "cue";
  chapter: "idea" | "company" | "boundary" | "support" | "closing";
  layout: "overview" | "chapter" | "scene";
  eyebrow: string;
  landmarkId?: string;
}
const slide = (
  id: string,
  title: [string, string],
  body: string,
  action: PresentationSlide["action"] = "none",
  chapter: PresentationSlide["chapter"] = "idea",
  extra: Partial<PresentationSlide> = {},
): PresentationSlide => ({
  id,
  title,
  body,
  action,
  chapter,
  layout: "scene",
  eyebrow: "",
  ...extra,
});
export function buildPresentation(routeIds: string[]): PresentationSlide[] {
  return [
    slide(
      "promise",
      ["A familiar feeling.", "Anywhere."],
      "A gentle companion for everyday independence and connection.",
      "none",
      "idea",
      { layout: "overview", eyebrow: "The product" },
    ),
    slide(
      "approach",
      ["Notice. Reassure.", "Stay connected."],
      "Sprout responds to a button press, a safe-zone exit, or unusual movement.",
      "none",
      "idea",
      { layout: "overview", eyebrow: "How it works" },
    ),
    slide(
      "innovation",
      ["One button.", "A familiar way home."],
      "Warm conversation, familiar photos and caregiver support, without complex menus.",
      "none",
      "idea",
      { layout: "overview", eyebrow: "Our innovation" },
    ),
    slide(
      "company-ready",
      ["Casual", "Chatting."],
      "She presses the side button when she wants company.",
      "companionship",
      "company",
      { layout: "chapter", eyebrow: "Scenario 01" },
    ),
    slide(
      "hello",
      ["Someone to", "talk to."],
      "One press starts a conversation.",
      "cue",
      "company",
      { eyebrow: "Casual Chatting" },
    ),
    slide(
      "conversation",
      ["A calmer", "moment."],
      "A steady heartbeat and a walk in her familiar area.",
      "cue",
      "company",
      { eyebrow: "Casual Chatting" },
    ),
    slide(
      "walk",
      ["Leaving", "the Zone."],
      "Sprout notices a simulated safe-zone exit and checks in automatically.",
      "help",
      "boundary",
      { layout: "chapter", eyebrow: "Scenario 02" },
    ),
    slide(
      "question",
      ["Help is", "close by."],
      "A simulated pattern of repeated movement prompts a check-in.",
      "cue",
      "support",
      { layout: "chapter", eyebrow: "Scenario 03 / Help & the Way Home" },
    ),
    slide(
      "sos",
      ["Family", "alerted."],
      "Her three-second SOS hold starts a simulated caregiver call.",
      "cue",
      "support",
      { eyebrow: "Help & the Way Home" },
    ),
    ...routeIds.flatMap((id, i) => [
      {
        ...slide(
          `place-${id}`,
          ["Do you see", "this place?"],
          "Press when you recognize it.",
          "cue",
          "support",
          { eyebrow: `The way home / ${String(i + 1).padStart(2, "0")}` },
        ),
        landmarkId: id,
      },
      slide(
        `direction-${id}`,
        ["One step", "closer."],
        "Press again when you arrive.",
        "cue",
        "support",
        { eyebrow: "The way home" },
      ),
    ]),
    slide(
      "closing",
      ["Home, with", "support."],
      "Her caregiver stays connected.",
      "cue",
      "closing",
      { layout: "overview", eyebrow: "WayHome" },
    ),
  ];
}
interface PresentationState {
  run: number;
  index: number;
  furthest: number;
  routeIds: string[];
  message: string;
  callReadyAt: number;
}
export const usePresentation = create<PresentationState>(() => ({
  run: 0,
  index: 0,
  furthest: 0,
  routeIds: [],
  message: "",
  callReadyAt: 0,
}));
export function presentationSlides() {
  const state = usePresentation.getState();
  return buildPresentation(
    state.routeIds.length
      ? state.routeIds
      : useVoicePreferences.getState().routeIds,
  );
}
export function presentationInterrupted() {
  const s = useStore.getState(),
    theatre = useTheatre.getState(),
    owned = theatre.incident;
  const flow = usePresentation.getState();
  if (
    theatre.scenario === "help" &&
    theatre.cue === 2 &&
    presentationSlides()[flow.index]?.id === "question"
  )
    return false;
  return (
    !!s.incident &&
    s.incident.stage !== "resolved" &&
    (s.incident.id !== owned?.id || s.incident.revision !== owned.revision)
  );
}

export function presentationAdvanceHold(
  state = usePresentation.getState(),
  slides = presentationSlides(),
) {
  if (presentationInterrupted())
    return "An active or newer SOS needs caregiver review before the presentation continues.";
  if (!canAdvancePresentation())
    return "Wait for Sprout to synchronize, or reconnect it from the header.";
  if (state.index >= slides.length - 1 || state.index < state.furthest)
    return null;
  if (slides[state.index]?.id === "sos" && Date.now() < state.callReadyAt)
    return "The staged caregiver response follows after three seconds.";
  const voice = useVoiceSession.getState();
  if (voice.phase === "waiting" && useTheatre.getState().cue >= 4)
    return voice.blocked || "Review the route before continuing.";
  if (presentationRouteNeedsRetry(state, slides))
    return "Reload this landmark before continuing.";
  if (
    slides[state.index]?.landmarkId &&
    voice.phase === "landmark" &&
    !voice.photoReady
  )
    return "Waiting for the landmark photo.";
  return null;
}

function routeLandmarkId(slide: PresentationSlide | undefined) {
  return slide?.landmarkId ?? (slide?.id.startsWith("direction-")
    ? slide.id.slice("direction-".length)
    : undefined);
}

export function presentationRouteNeedsRetry(
  state = usePresentation.getState(),
  slides = presentationSlides(),
) {
  if (state.index !== state.furthest) return false;
  const slide = slides[state.index];
  const id = routeLandmarkId(slide);
  if (!slide || !id) return false;
  const phase = useVoiceSession.getState().phase;
  const expected = slide.landmarkId ? "landmark" : "direction";
  return phase !== expected || currentLandmark()?.id !== id;
}

export function retryPresentationRoute() {
  const state = usePresentation.getState();
  const slides = presentationSlides();
  if (presentationInterrupted() || !presentationRouteNeedsRetry(state, slides))
    return false;
  const id = routeLandmarkId(slides[state.index]);
  if (!id) return false;
  const stop = state.routeIds.indexOf(id);
  const index = slides.findIndex((item) => item.landmarkId === id);
  if (stop < 0 || index < 0 || !retrySupportLandmark(state.routeIds, stop))
    return false;
  useTheatre.setState({ error: "" });
  usePresentation.setState({ index, furthest: index, message: "" });
  return true;
}

export function presentationNextCue(
  current: PresentationSlide,
  next: PresentationSlide | undefined,
  reviewing: boolean,
) {
  if (!next) return null;
  if (reviewing) return "Continue to where you left off.";
  if (next.id === "hello") return "Next starts the conversation.";
  if (next.id === "walk") return "Next shows the automatic safe-zone alert.";
  if (next.id === "question")
    return "Next shows the automatic movement check-in.";
  if (next.id === "sos") return "Next stages the three-second SOS hold.";
  if (current.id === "sos")
    return "The first photo appears after the caregiver answers.";
  if (current.landmarkId) return "Next confirms she sees this place.";
  if (current.id.startsWith("direction-"))
    return "Next confirms she has arrived at this place.";
  return null;
}

export function nextPresentation() {
  const state = usePresentation.getState();
  const slides = presentationSlides();
  const hold = presentationAdvanceHold(state, slides);
  if (hold) {
    if (presentationInterrupted()) usePresentation.setState({ message: hold });
    return false;
  }
  const next = slides[state.index + 1];
  if (!next) return false;
  if (state.index < state.furthest) {
    usePresentation.setState({ index: state.index + 1, message: "" });
    return true;
  }
  if (!state.routeIds.length)
    usePresentation.setState({
      routeIds: [...useVoicePreferences.getState().routeIds],
    });
  let okay = true;
  if (next.action === "companionship") {
    if (useTheatre.getState().scenario) stopTheatre();
    okay = startTheatre("companionship");
  } else if (next.action === "help") {
    stopTheatre();
    useVoicePreferences.setState({
      routeIds: usePresentation.getState().routeIds,
    });
    okay = startTheatre("help") && advanceTheatre();
  } else if (next.action === "cue") okay = advanceTheatre();
  if (!okay) {
    usePresentation.setState({
      message:
        useTheatre.getState().error ||
        "Wait for the picture or review the current request.",
    });
    return false;
  }
  usePresentation.setState({
    index: state.index + 1,
    furthest: state.index + 1,
    callReadyAt: next.id === "sos" ? Date.now() + 3000 : state.callReadyAt,
    message: "",
  });
  return true;
}
export function previousPresentation() {
  usePresentation.setState((s) => ({
    index: Math.max(0, s.index - 1),
    message: "",
  }));
}

export function resetPresentationSlides() {
  usePresentation.setState((state) => ({
    run: state.run + 1,
    index: 0,
    furthest: 0,
    routeIds: [],
    callReadyAt: 0,
    message: "",
  }));
}

export function restartPresentation() {
  const s = useStore.getState();
  if (s.incident && s.incident.stage !== "resolved") {
    usePresentation.setState({
      message: "Explicit caregiver resolution is required before restarting.",
    });
    return false;
  }
  stopTheatre();
  s.reset({ preserveContent: true });
  useZone.getState().reset();
  useVoiceSession.setState({ paused: false, context: "" });
  resetPresentationSlides();
  return true;
}
