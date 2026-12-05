import { create } from "zustand";
import { stageLines } from "./voiceScript";
import { useStore } from "../store";
import { useZone } from "../zone/store";
import { usePresenterSession } from "../components/presenterSession";
import { useCaregiverPopups } from "../services/caregiverPopup";
import {
  useVoicePreferences,
  useVoiceSession,
  speakLine,
  shortPress,
  syncVoiceContext,
  nextSupportBeat,
  confirmLandmark,
  currentLandmark,
  navigationGate,
  restartSupport,
} from "./voiceModel";

export type TheatreScenario = "companionship" | "help";
interface TheatreState {
  scenario: TheatreScenario | null;
  cue: number;
  caption: string;
  actor: string;
  error: string;
  complete: boolean;
  call: "none" | "ringing" | "connected";
  incident: { id: string; revision: number } | null;
}
export const useTheatre = create<TheatreState>(() => ({
  scenario: null,
  cue: 0,
  caption: "Choose a scene",
  actor: "",
  error: "",
  complete: false,
  call: "none",
  incident: null,
}));
const t = () => useTheatre.getState();
const core = () => useStore.getState();
const open = () => !!core().incident && core().incident!.stage !== "resolved";

let alertAudio: AudioContext | null = null;
export function boundaryChime() {
  try {
    alertAudio ??= new AudioContext();
    void alertAudio.resume();
    const now = alertAudio.currentTime;
    for (let i = 0; i < 3; i++) {
      const start = now + i * 0.28,
        tone = alertAudio.createOscillator(),
        gain = alertAudio.createGain();
      tone.type = "sine";
      tone.frequency.value = i === 1 ? 880 : 740;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.07, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      tone.connect(gain).connect(alertAudio.destination);
      tone.start(start);
      tone.stop(start + 0.18);
    }
  } catch {
    useTheatre.setState({
      error:
        "The alert sound is unavailable. Continue the staged cue visually.",
    });
  }
}
let boundaryVoiceTimer: ReturnType<typeof setTimeout> | undefined;
function cancelBoundaryVoice() {
  clearTimeout(boundaryVoiceTimer);
  boundaryVoiceTimer = undefined;
}
function scheduleBoundaryVoice() {
  cancelBoundaryVoice();
  boundaryVoiceTimer = setTimeout(() => {
    boundaryVoiceTimer = undefined;
    if (
      t().scenario === "help" &&
      t().cue === 1 &&
      !open() &&
      !useVoiceSession.getState().paused
    )
      speakLine("check-in", stageLines.boundary);
  }, 850);
}
export function stopTheatre() {
  cancelBoundaryVoice();
  useTheatre.setState({
    scenario: null,
    complete: false,
    caption: "Scene ended",
    actor: "",
    call: "none",
    incident: null,
  });
  usePresenterSession.getState().show(null);
  useVoiceSession.setState({ paused: true });
  // Stopping a performance never resets the core incident or device readings.
}
export function disposeTheatreAudio() {
  cancelBoundaryVoice();
  void alertAudio?.close().catch(() => undefined);
  alertAudio = null;
}

export function startTheatre(scenario: TheatreScenario) {
  if (open()) {
    useTheatre.setState({
      error:
        "Resolve the current SOS through caregiver review before starting another scene.",
    });
    return false;
  }
  if (
    core().mode !== "NORMAL" ||
    useZone.getState().active ||
    core().queuedCheckIn ||
    core().familyRequest?.status === "waiting"
  ) {
    useTheatre.setState({
      error:
        "Finish the current request or use Restart story in About before staging a new scene.",
    });
    return false;
  }
  if (navigationGate(core())) {
    useTheatre.setState({
      error:
        "Device observations need review before this healthy-walk fixture. They have not been changed.",
    });
    return false;
  }
  useVoicePreferences.setState({ inputMode: "theatre", voiceEnabled: true });
  useVoiceSession.setState({ paused: false });
  usePresenterSession.getState().show("home");
  useTheatre.setState({
    scenario,
    cue: 0,
    caption:
      scenario === "companionship"
        ? "Inside the safe zone"
        : "An ordinary walk",
    actor:
      scenario === "companionship"
        ? "She feels lonely. Wait for her to press the watch button, then press Space."
        : "She begins walking. When she crosses the staged boundary, press Space.",
    error: "",
    complete: false,
    call: "none",
    incident: null,
  });
  speakLine("idle", "");
  return true;
}

/** An explicit presenter action can accompany an SOS sent outside a scene. */
export function resumeSOSTheatre() {
  if (!open()) return false;
  useVoicePreferences.setState({ inputMode: "theatre", voiceEnabled: true });
  useVoiceSession.setState({ paused: false });
  usePresenterSession.getState().show("sos");
  restartSupport();
  const incident = core().incident!;
  useTheatre.setState({
    scenario: "help",
    cue: 3,
    caption: "Support begins",
    actor:
      "SOS is already active. Press Space to continue the staged caregiver call and reassurance.",
    error: "",
    complete: false,
    call: "ringing",
    incident: { id: incident.id, revision: incident.revision },
  });
  core().notifyCaregiver(
    `Theatre cue: simulated caregiver call to ${core().settings.caregiver} started — existing SOS retained`,
    true,
  );
  return true;
}

export function advanceTheatre() {
  const state = t();
  if (!state.scenario || state.complete || useVoiceSession.getState().paused)
    return false;
  if (
    useVoiceSession.getState().phase === "waiting" &&
    state.scenario === "help" &&
    state.cue >= 4
  ) {
    useTheatre.setState({
      error:
        "Directions are paused. Review the route/device information before continuing; no landmark was confirmed.",
    });
    return false;
  }
  if (
    open() &&
    !(state.scenario === "help" && state.cue === 2) &&
    (core().incident!.id !== state.incident?.id ||
      core().incident!.revision !== state.incident?.revision)
  ) {
    useTheatre.setState({
      error:
        "A new SOS interrupted the script. Keep support active and review the latest incident.",
    });
    return false;
  }
  cancelBoundaryVoice();
  useTheatre.setState({ error: "" });
  const next = state.cue + 1;
  if (state.scenario === "companionship") {
    if (next === 1) {
      shortPress();
      speakLine("chat", stageLines.hello);
      useTheatre.setState({
        caption: "A familiar hello",
        actor: "She answers: Yes, I feel good. Then press Space.",
      });
    } else if (next === 2) {
      // A fictional sample, explicitly labelled on the presenter surface. It
      // does not set a physiological reading or certify the actress's health.
      speakLine("chat", stageLines.pulse);
      useTheatre.setState({
        caption: "A calm conversation",
        actor:
          "Scripted pulse: 78 bpm. No real measurement or health assessment. Let the actress respond, then press Space.",
      });
    } else if (next === 3) {
      speakLine("chat", stageLines.breathe);
      useTheatre.setState({
        caption: "A little companionship",
        actor:
          "She takes a breath with Sprout. Press Space to finish this scene.",
      });
    } else {
      speakLine("idle", stageLines.goodbye);
      useTheatre.setState({
        caption: "Still her own day",
        actor: "Scene complete. The watch returns to a quiet Sprout.",
        complete: true,
      });
    }
  } else if (next === 1) {
    const zone = useZone.getState();
    // Explicit staged fixture. No GPS/sensor readings or wear observations are
    // repaired. Existing presenter ownership pauses the nonurgent zone ladder.
    usePresenterSession.getState().show("outside");
    useZone.setState({
      distanceM: zone.radiusM + 100,
      active: true,
      level: 1,
      prompt: false,
      wanderTo: null,
      buzzAt: 0,
      lastEvent: "theatre boundary cue",
    });
    core().notifyCaregiver(
      "Theatre cue: wearer crossed the staged safe-zone boundary — simulated location, not a GPS detection",
    );
    core().event("CHECK");
    syncVoiceContext();
    speakLine("check-in", "");
    boundaryChime();
    scheduleBoundaryVoice();
    useTheatre.setState({
      caption: "A gentle alert",
      actor:
        "Three soft beeps. She looks at her watch. Press Space when she notices it.",
    });
  } else if (next === 2) {
    speakLine("check-in", stageLines.concern);
    useTheatre.setState({
      caption: "A change worth checking",
      actor:
        "Scripted unusual pulse + movement, not a live detection. She holds her prop button for three seconds. Press Space when the hold finishes; no website hold is needed.",
    });
  } else if (next === 3) {
    if (!open())
      core().event(
        "SOS",
        "Theatre cue: actress completed the three-second SOS hold — staged interaction",
      );
    syncVoiceContext();
    const incident = core().incident!;
    useTheatre.setState({
      incident: { id: incident.id, revision: incident.revision },
      call: "ringing",
      caption: "Support begins",
      actor:
        "SOS is active. The staged caregiver response appears after three seconds. No real call is made.",
    });
    core().notifyCaregiver(
      `Theatre cue: simulated caregiver call to ${core().settings.caregiver} started — no real call`,
      true,
    );
    useCaregiverPopups
      .getState()
      .notify(
        "Simulated caregiver call",
        "SOS support requested in the performance",
        true,
      );
    speakLine("calming", stageLines.sos);
  } else if (next === 4) {
    useTheatre.setState({
      call: "connected",
      caption: "A familiar voice is close",
      actor:
        "The caregiver answers in the performance and the first picture appears. Wait for recognition, then press Space.",
    });
    core().notifyCaregiver(
      "Theatre cue: caregiver answered the simulated call — SOS remains active",
    );
    nextSupportBeat();
    const v = useVoiceSession.getState();
    if (v.phase === "waiting")
      useTheatre.setState({
        error: v.blocked || "Review the route before continuing.",
      });
  } else {
    const phase = useVoiceSession.getState().phase;
    if (phase === "calming" || phase === "direction") {
      nextSupportBeat();
      const current = useVoiceSession.getState();
      if (current.phase === "waiting") {
        useTheatre.setState({
          error: current.blocked || "Review the route before continuing.",
        });
        return false;
      }
      if (current.phase === "complete") {
        useTheatre.setState({
          caption: "A familiar place, with support",
          actor:
            "Final place recognized in the staged route. Caregiver must independently check on her and explicitly resolve SOS.",
          complete: true,
        });
      } else
        useTheatre.setState({
          caption: "Something familiar",
          actor: `Wait for ${currentLandmark()?.name || "the picture"} to load. She says yes or presses the button when she sees it; then press Space.`,
        });
    } else if (phase === "landmark") {
      if (!confirmLandmark("button")) {
        useTheatre.setState({
          error:
            "Wait for the exact image to load, or review the paused route. This cue has not advanced.",
        });
        return false;
      }
      useTheatre.setState({
        caption: "One calm instruction",
        actor:
          "She walks toward the pictured place in the performance. When she arrives and presses the prop button, press Space for the next photo.",
      });
    } else return false;
  }
  useTheatre.setState({ cue: next });
  return true;
}
