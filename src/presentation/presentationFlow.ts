import { remoteCallHold } from "../connected/session";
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
import { playScriptCue, scriptCues, type ScriptCueId } from "./scriptStory";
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
  action: "none" | "companionship" | "help" | "cue" | "script";
  /** Stage script cue (action "script"). */
  cue?: ScriptCueId;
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
// The route argument is kept for the presenter's route tools; the stage
// script itself always uses the blue gate (scriptStory.ts).
export function buildPresentation(
  _routeIds: string[] = [],
): PresentationSlide[] {
  const scene = (
    id: ScriptCueId,
    title: [string, string],
    body: string,
    chapter: PresentationSlide["chapter"],
    eyebrow: string,
    layout: PresentationSlide["layout"] = "scene",
  ) => slide(id, title, body, "script", chapter, { cue: id, eyebrow, layout });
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
    scene(
      "walk",
      ["The usual", "walk."],
      "She walks Biscuit and shows a friend her son's photo.",
      "company",
      "Scene 01",
      "chapter",
    ),
    scene(
      "notice",
      ["Momo notices", "a change."],
      "She passes the same corner twice. Her son's phone: “Mum may be lost.”",
      "boundary",
      "Scene 02",
      "chapter",
    ),
    scene(
      "offer",
      ["Help getting", "home?"],
      "Momo checks in and offers to guide her home.",
      "boundary",
      "Momo notices a change",
    ),
    scene(
      "garden",
      ["Past the", "garden."],
      "Home shows a familiar photo and one simple direction.",
      "support",
      "Guide me home / 01",
    ),
    scene(
      "bakery",
      ["Left at the", "bakery."],
      "One familiar place at a time.",
      "support",
      "Guide me home / 02",
    ),
    scene(
      "gate",
      ["Walk to the", "blue gate."],
      "Then turn left. Home is close.",
      "support",
      "Guide me home / 03",
    ),
    scene(
      "call",
      ["A health", "emergency."],
      "Dizzy at the blue gate, she calls her son.",
      "support",
      "Scene 03",
      "chapter",
    ),
    scene(
      "police",
      ["Her son", "calls the police."],
      "He sends them a photo of where she is: the blue gate on Oak Street.",
      "support",
      "A health emergency",
    ),
    scene(
      "arrive",
      ["Help", "arrives."],
      "A police officer finds her by the blue gate.",
      "support",
      "A health emergency",
    ),
    scene(
      "home",
      ["Back", "at home."],
      "She opens Game and picks her park.",
      "closing",
      "Scene 04",
      "chapter",
    ),
    slide(
      "closing",
      ["Home, with", "support."],
      "Her caregiver stays connected.",
      "none",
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
  run: Date.now(),
  index: 0,
  furthest: 0,
  routeIds: [],
  message: "",
  callReadyAt: 0,
}));
export function scriptCallKey() {
  return `script:${usePresentation.getState().run}`;
}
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
    return "Wait for the bracelet to synchronize, or reconnect it from the header.";
  if (state.index >= slides.length - 1 || state.index < state.furthest)
    return null;
  if (slides[state.index]?.id === "call") {
    const phoneHold = remoteCallHold(scriptCallKey());
    if (phoneHold) return phoneHold;
  }
  if (slides[state.index]?.id === "sos") {
    const i = useStore.getState().incident;
    const phoneHold = remoteCallHold(i ? `${i.id}:${i.revision}` : null);
    if (phoneHold) return phoneHold;
  }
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
  return (
    slide?.landmarkId ??
    (slide?.id.startsWith("direction-")
      ? slide.id.slice("direction-".length)
      : undefined)
  );
}

export function presentationRouteNeedsRetry(
  state = usePresentation.getState(),
  slides = presentationSlides(),
) {
  if (state.index !== state.furthest) return false;
  const slide = slides[state.index];
  const scriptedPhoto = slide?.cue && scriptCues[slide.cue].photo;
  if (scriptedPhoto)
    return (
      useVoiceSession.getState().phase !== "direction" ||
      currentLandmark()?.id !== scriptedPhoto
    );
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
  const current = slides[state.index];
  if (current?.cue && scriptCues[current.cue].photo) {
    const okay = playScriptCue(current.cue);
    if (okay) usePresentation.setState({ message: "" });
    return okay;
  }
  const id = routeLandmarkId(current);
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
  const hints: Partial<Record<string, string>> = {
    walk: "Next starts the usual walk.",
    notice: "Next: the bracelet buzzes and Momo asks “Are you okay?”",
    offer: "Next: Momo offers to guide her home.",
    garden: "Next: Home opens and shows the garden.",
    bakery: "Next: turn left toward the bakery.",
    gate: "Next shows the blue gate and the direction.",
    call: "Next: she calls her son.",
    police: "Next: her son calls the police and sends her location.",
    arrive: "Next: help arrives.",
    home: "Next: back at home.",
  };
  return hints[next.id] ?? null;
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
  else if (next.action === "script" && next.cue) okay = playScriptCue(next.cue);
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
  usePresentation.setState({
    run: usePresentation.getState().run + 1,
    index: 0,
    furthest: 0,
    routeIds: [],
    callReadyAt: 0,
    message: "",
  });
  return true;
}
