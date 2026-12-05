import { canAdvancePresentation } from "./presentationGuard";
import { create } from "zustand";
import { useStore } from "../store";
import { useZone } from "../zone/store";
import { useVoicePreferences, useVoiceSession } from "./voiceModel";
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
      "Movement, location and pulse inform a gentle check-in.",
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
      "A little company, whenever she wants it.",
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
      "A gentle alert helps her turn back.",
      "help",
      "boundary",
      { layout: "chapter", eyebrow: "Scenario 02" },
    ),
    slide(
      "question",
      ["Help is", "close by."],
      "A change in pulse and movement prompts a check-in.",
      "cue",
      "support",
      { layout: "chapter", eyebrow: "Scenario 03 / Help & the Way Home" },
    ),
    slide(
      "sos",
      ["Family", "alerted."],
      "Her caregiver receives an urgent call.",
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
export function nextPresentation() {
  const state = usePresentation.getState();
  if (!canAdvancePresentation()) {
    usePresentation.setState({
      message:
        "Wait for the watch to synchronize, or reconnect it from Presenter settings.",
    });
    return false;
  }
  if (presentationInterrupted()) {
    usePresentation.setState({
      message:
        "An active or newer SOS needs caregiver review before the presentation continues.",
    });
    return false;
  }
  const slides = presentationSlides();
  const next = slides[state.index + 1];
  if (!next) return false;
  if (state.index < state.furthest) {
    usePresentation.setState({ index: state.index + 1, message: "" });
    return true;
  }
  if (
    slides[state.index]?.id === "sos" &&
    next.landmarkId &&
    Date.now() < state.callReadyAt
  ) {
    usePresentation.setState({
      message: "The staged caregiver response follows after three seconds.",
    });
    return false;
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
