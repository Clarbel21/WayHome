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
import { useConnection } from "../connected/session";
import { useWatchVoice } from "./recordedSpeech";
import {
  fingerprint,
  speakLine,
  useVoicePreferences,
  useVoiceSession,
  type VoicePhase,
} from "./voiceModel";

/** The blue gate is shown with the existing home photo (blue gate, red roof). */
export const BLUE_GATE_PHOTO = "story-home";

/** The arrow that pops in the middle of each route photo (1 of 3 .. 3 of 3). */
export type TurnArrow = "straight" | "left" | "right";
export const PHOTO_TURN: Record<string, TurnArrow> = {
  "story-garden": "straight",
  "story-bakery": "left",
  [BLUE_GATE_PHOTO]: "left",
};

export type ScriptCueId =
  | "walk"
  | "notice"
  | "offer"
  | "garden"
  | "bakery"
  | "gate"
  | "call"
  | "police"
  | "arrive"
  | "home";

interface ScriptCue {
  phase: VoicePhase;
  line: string;
  /** Watch buzz: the three soft beeps. */
  buzz?: boolean;
  /** Landmark photo shown on the watch (the existing Guide Home route). */
  photo?: string;
  call: "none" | "ringing" | "connected" | "police";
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
  // A watch with a speaker rings itself; the laptop stays quiet.
  if (useConnection.getState().credentials?.role === "presenter") return;
  if (!useWatchVoice.getState().watchSpeaks) ringLaptop();
  answerTimer = setTimeout(() => {
    answerTimer = undefined;
    if (
      useTheatre.getState().call === "ringing" &&
      useConnection.getState().credentials?.role !== "presenter"
    )
      useTheatre.setState({ call: "connected" });
  }, RING_ANSWER_MS);
}
function ringLaptop() {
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
      "She passes the same corner twice and stops. The bracelet buzzes. After Momo, she says: “I think I'm lost.”",
    notify: [
      "Mum may be lost",
      "She passed the same corner twice · simulated",
      true,
    ],
  },
  offer: {
    phase: "check-in",
    line: stageLines.dinner,
    call: "none",
    caption: "Momo offers help",
    actor: "After Momo, she says: “Yes, please. Take me home, Momo.”",
  },
  garden: {
    phase: "direction",
    line: "Go straight to the garden gate.",
    photo: "story-garden",
    call: "none",
    caption: "Guide me home · 1 of 3",
    actor: "The bracelet opens Home. She walks toward the community garden.",
    notify: ["Guiding Mum home", "1 of 3 · the community garden"],
  },
  bakery: {
    phase: "direction",
    line: "Turn left toward the bakery.",
    photo: "story-bakery",
    call: "none",
    caption: "Guide me home · 2 of 3",
    actor: "She passes the garden and turns left toward the bakery.",
    notify: ["Guiding Mum home", "2 of 3 · the neighbourhood bakery"],
  },
  gate: {
    phase: "direction",
    line: stageLines.blueGate,
    photo: BLUE_GATE_PHOTO,
    call: "none",
    caption: "Guide me home · 3 of 3",
    actor: "The blue gate photo and the arrow. She walks to the blue gate.",
    notify: ["Guiding Mum home", "3 of 3 · the blue gate"],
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
  police: {
    phase: "check-in",
    line: stageLines.police,
    call: "police",
    caption: "Her son calls the police",
    actor:
      "Son: “My mum is having trouble breathing. She's by the blue gate on Oak Street. Please send an ambulance.” He sends the photo of where she is. Demo only, no real call.",
    notify: [
      "Police called",
      "Location photo sent · blue gate, Oak Street · demo only",
      true,
    ],
  },
  arrive: {
    phase: "chat",
    line: "",
    call: "none",
    caption: "Help arrives",
    actor:
      "Police officer: “Your son told us where you were. The ambulance is here.”",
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
    ? useStore.getState().landmarks.find((l) => l.id === cue.photo)
    : undefined;
  if (
    cue.photo &&
    (!landmark ||
      !landmark.photo.trim() ||
      !landmark.instruction.trim())
  ) {
    useTheatre.setState({
      error:
        "This demo photo is unavailable. Reload the presentation to restore the scene.",
    });
    return false;
  }
  speakLine(cue.phase, cue.line, {
    paused: false,
    blocked: null,
    route: landmark
      ? [{ id: landmark.id, fingerprint: fingerprint(landmark) }]
      : [],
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
    useStore
      .getState()
      .notifyCaregiver(`Stage script: ${title} — ${body}`, !!urgent);
  }
  return true;
}
