/**
 * The stage script (docs/scripts/stage-script-v3.md), one cue per slide.
 * Everything here is staged: no GPS, sensor, call or emergency is real, and
 * the core incident/check-in state is never touched, so a real SOS from the
 * watch still interrupts the story exactly as before.
 */
import { useStore } from "../store";
import { useCaregiverPopups } from "../services/caregiverPopup";
import { stageLines } from "./voiceScript";
import { boundaryChime, useTheatre } from "./theatre";
import {
  fingerprint,
  speakLine,
  useVoicePreferences,
  useVoiceSession,
  type VoicePhase,
} from "./voiceModel";

/** The blue gate is shown with the existing home photo (blue gate, red roof). */
export const BLUE_GATE_PHOTO = "story-home";

export type ScriptCueId =
  | "walk"
  | "notice"
  | "offer"
  | "gate"
  | "call"
  | "ambulance"
  | "arrive"
  | "home";

interface ScriptCue {
  phase: VoicePhase;
  line: string;
  /** Watch buzz: the three soft beeps. */
  buzz?: boolean;
  photo?: boolean;
  call: "none" | "ringing" | "connected" | "ambulance";
  caption: string;
  /** Presenter notes (P panel): who says what. */
  actor: string;
  /** What her son's phone receives. */
  notify?: [title: string, body: string, urgent?: boolean];
}

/**
 * The simulated call: the laptop rings like a phone (two tones, 1 s on, 1 s
 * off) until her son answers, about two rings later. Any other cue, Back or
 * Reset ends the ringing.
 */
export const RING_ANSWER_MS = 4000;
let ringAudio: AudioContext | null = null;
let ringGain: GainNode | null = null;
let answerTimer: ReturnType<typeof setTimeout> | undefined;
function startRinging() {
  stopRinging();
  try {
    ringAudio ??= new AudioContext();
    void ringAudio.resume();
    const now = ringAudio.currentTime;
    ringGain = ringAudio.createGain();
    ringGain.gain.value = 0.0001;
    for (let i = 0; i < 3; i++) {
      const on = now + i * 2;
      ringGain.gain.setValueAtTime(0.0001, on);
      ringGain.gain.exponentialRampToValueAtTime(0.06, on + 0.03);
      ringGain.gain.setValueAtTime(0.06, on + 1);
      ringGain.gain.exponentialRampToValueAtTime(0.0001, on + 1.05);
    }
    ringGain.connect(ringAudio.destination);
    for (const hz of [440, 480]) {
      const tone = ringAudio.createOscillator();
      tone.frequency.value = hz;
      tone.connect(ringGain);
      tone.start(now);
      tone.stop(now + 6);
    }
  } catch {
    // The call card still shows "Calling"; the ring is optional.
  }
  answerTimer = setTimeout(() => {
    answerTimer = undefined;
    if (useTheatre.getState().call === "ringing")
      useTheatre.setState({ call: "connected" });
  }, RING_ANSWER_MS);
}
function stopRinging() {
  clearTimeout(answerTimer);
  answerTimer = undefined;
  ringGain?.disconnect();
  ringGain = null;
}
useTheatre.subscribe((state, before) => {
  if (state.call !== "ringing" && before.call === "ringing") stopRinging();
});

export const scriptCues: Record<ScriptCueId, ScriptCue> = {
  walk: {
    phase: "idle",
    line: "",
    call: "none",
    caption: "The usual walk",
    actor:
      "Grandmother walks Biscuit and shows her friend her son's photo: “That's my son. He works far away, but he calls me on Momo.” Biscuit runs off.",
  },
  notice: {
    phase: "check-in",
    line: stageLines.okay,
    buzz: true,
    call: "none",
    caption: "Momo notices a change",
    actor:
      "She passes the same corner twice and stops. The watch buzzes. After Momo, she says: “I think I'm lost.”",
    notify: ["Mum may be lost", "She passed the same corner twice · simulated", true],
  },
  offer: {
    phase: "check-in",
    line: stageLines.dinner,
    call: "none",
    caption: "Momo offers help",
    actor: "After Momo, she says: “Yes, please. Take me home, Momo.”",
  },
  gate: {
    phase: "direction",
    line: stageLines.blueGate,
    photo: true,
    call: "none",
    caption: "Guide me home",
    actor: "Home opens with the blue gate and one direction. She walks to the gate.",
    notify: ["Guiding Mum home", "Next: the blue gate"],
  },
  call: {
    phase: "check-in",
    line: "",
    call: "ringing",
    caption: "She calls her son",
    actor:
      "At the gate she feels dizzy, sits down, taps Call and chooses her son. Son and grandmother act the call: “Can you see a street sign?” “Oak Street. I'm by the blue gate.”",
    notify: ["Mum is calling", "Near the blue gate · Oak Street", true],
  },
  ambulance: {
    phase: "check-in",
    line: "",
    call: "ambulance",
    caption: "Her son sends help",
    actor:
      "Son: “My mum is having trouble breathing. She's by the blue gate on Oak Street. Please send an ambulance.” Demo only, no real call.",
    notify: ["Ambulance called", "Oak Street · blue gate · demo only", true],
  },
  arrive: {
    phase: "chat",
    line: "",
    call: "none",
    caption: "Help arrives",
    actor: "Police officer: “Your son told us where you were. The ambulance is here.”",
    notify: ["Help is with Mum", "Ambulance at Oak Street · demo only"],
  },
  home: {
    phase: "idle",
    line: "",
    call: "none",
    caption: "Back at home",
    actor:
      "Her son brings her home. Biscuit waits by the door. She opens Game and picks her park (improvised): “That's our park, Biscuit.”",
    notify: ["Mum is home", "She played Game and picked her park"],
  },
};

/** Show one cue on the watch (face, photo, Momo's line) and the son's phone. */
export function playScriptCue(id: ScriptCueId) {
  const cue = scriptCues[id];
  useVoicePreferences.setState({ inputMode: "theatre", voiceEnabled: true });
  const landmark = cue.photo
    ? useStore.getState().landmarks.find((l) => l.id === BLUE_GATE_PHOTO)
    : undefined;
  speakLine(cue.phase, cue.line, {
    paused: false,
    blocked: null,
    route: landmark ? [{ id: landmark.id, fingerprint: fingerprint(landmark) }] : [],
    index: 0,
    confirmed: [],
    photoReady: !!landmark,
    photoEpoch: useVoiceSession.getState().photoEpoch + 1,
  });
  useTheatre.setState({
    scenario: "help",
    cue: 0,
    caption: cue.caption,
    actor: cue.actor,
    error: "",
    complete: id === "home",
    call: cue.call,
    incident: null,
  });
  if (cue.buzz) boundaryChime();
  if (cue.call === "ringing") startRinging();
  if (cue.notify) {
    const [title, body, urgent] = cue.notify;
    useCaregiverPopups.getState().notify(title, body, !!urgent);
    useStore.getState().notifyCaregiver(`Stage script: ${title} — ${body}`, !!urgent);
  }
  return true;
}
