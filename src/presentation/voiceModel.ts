import { create } from "zustand";
import { persist } from "zustand/middleware";
import { navigable, useStore, type Landmark } from "../store";
import { useCaregiverPopups } from "../services/caregiverPopup";

export type VoicePhase =
  | "idle"
  | "chat"
  | "check-in"
  | "calming"
  | "landmark"
  | "direction"
  | "waiting"
  | "complete";
export type Intent = "help" | "yes" | "no" | "repeat" | "other";
export type CoreState = ReturnType<typeof useStore.getState>;
export const CHURCH_ID = "story-church";
export const DEFAULT_ROUTE = ["story-garden", "story-bakery", "story-home"];
const OLD_ROUTE = ["garden", "bakery", "library", "home"];
export const storyPlaces = [
  {
    id: "story-garden",
    name: "Community garden",
    file: "garden-v1.png",
    previousInstruction: "Walk toward the green garden gate.",
    instruction: "Go straight to the garden gate.",
    recognition: "Look for the green arch with flowers over the gate.",
  },
  {
    id: "story-bakery",
    name: "Neighborhood bakery",
    file: "bakery-v1.png",
    previousInstruction: "Continue to the bakery with the peach door.",
    instruction: "Turn left toward the bakery.",
    recognition:
      "Look for the red-and-white striped awning and the peach door.",
  },
  {
    id: "story-home",
    name: "Home",
    file: "home-v1.png",
    previousInstruction: "Your front door is just ahead. Welcome home.",
    instruction: "Go straight to the blue gate.",
    recognition: "Look for the blue gate and the red roof.",
  },
];
/** New images never inherit approval from the older illustrated sample places. */
export function prepareStoryPlaces() {
  for (const place of storyPlaces) {
    const existing = useStore.getState().landmarks.find((l) => l.id === place.id);
    if (existing) {
      // Review new directions before reusing approval for an older demo route.
      if (existing.instruction === place.previousInstruction)
        useStore.getState().saveLandmark({
          ...existing,
          instruction: place.instruction,
          approved: false,
        });
      continue;
    }
    useStore.getState().saveLandmark({
      id: place.id,
      name: place.name,
      instruction: place.instruction,
      recognition: place.recognition,
      photo: `${import.meta.env.BASE_URL}story/landmarks/${place.file}`,
      approved: false,
      enabled: true,
      notes:
        "Fictional AI-generated photo for the stage demo. Independently review for navigation; not a real location.",
    });
  }
}
export const SUPPORT_PAUSE_MS = 6500;

interface VoicePreferences {
  voiceEnabled: boolean;
  inputMode: "theatre" | "live";
  routeIds: string[];
}
export const useVoicePreferences = create<VoicePreferences>()(
  persist(
    () => ({
      voiceEnabled: true,
      inputMode: "theatre" as "theatre" | "live",
      routeIds: DEFAULT_ROUTE,
    }),
    {
      name: "wayhome-voice-preferences-v1",
      merge: (saved, current): VoicePreferences => {
        const value = saved as Partial<VoicePreferences> | null;
        return {
          ...current,
          voiceEnabled:
            typeof value?.voiceEnabled === "boolean"
              ? value.voiceEnabled
              : true,
          inputMode: value?.inputMode === "live" ? "live" : "theatre",
          routeIds:
            Array.isArray(value?.routeIds) &&
            value.routeIds.every((id) => typeof id === "string")
              ? JSON.stringify(value.routeIds) === JSON.stringify(OLD_ROUTE)
                ? DEFAULT_ROUTE
                : JSON.stringify(value.routeIds) ===
                    JSON.stringify([CHURCH_ID, "home"])
                  ? [CHURCH_ID, "story-home"]
                  : value.routeIds.slice(0, 20)
              : DEFAULT_ROUTE,
        };
      },
    },
  ),
);

export interface RouteStop {
  id: string;
  fingerprint: string;
}
export const fingerprint = (l: Landmark) =>
  JSON.stringify([
    l.id,
    l.name,
    l.photo,
    l.photoId ?? "",
    l.instruction,
    l.recognition ?? "",
    l.approved,
    l.enabled !== false,
  ]);

export function interpretVoice(input: string, context: VoicePhase): Intent {
  const text = input
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[.,!?]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  // Negation is checked before broad help words, and negative feeling answers
  // before an incidental "yes". No substring matching (e.g. "yesterday").
  const affirmativeHelp =
    /\b(?:help me|(?:i )?need (?:some )?help|need assistance|sos)\b/.test(
      text,
    ) && !/\b(?:don't|do not) need (?:any )?help\b/.test(text);
  if (
    /\b(?:not lost|not confused|(?:don't|do not) need (?:any )?help|no emergency)\b/.test(
      text,
    ) &&
    !affirmativeHelp
  )
    return "other";
  if (
    /\b(?:not (?:feeling )?(?:okay|ok|well)|(?:don't|do not) feel (?:okay|ok|well)|lost|confused|help me|need (?:some )?help|need assistance|can't find my way|cannot find my way|emergency|sos|tersesat|tolong)\b/.test(
      text,
    ) ||
    /^(?:lost|help)$/.test(text)
  )
    return "help";
  if (
    /\b(?:can't|cannot|don't|do not|cannot) see\b|\bnot (?:yet|sure)\b|^(?:no|nope|belum|tidak)\b/.test(
      text,
    )
  )
    return context === "check-in" ? "help" : "no";
  if (
    /\b(?:yes|yeah|yep|i see it|can see it|okay|ok|fine|baik|ya)\b/.test(text)
  )
    return "yes";
  if (/\b(?:repeat|again|say that again|pardon)\b/.test(text)) return "repeat";
  return "other";
}

export function navigationGate(
  core: Pick<CoreState, "connected" | "wearStatus" | "signals">,
): string | null {
  if (!core.connected)
    return "I'm having trouble with the watch connection, so let's stay here together while your family helps.";
  if (core.wearStatus !== "likely_worn")
    return "We need to check how the watch is sitting before we continue, so let's pause here together.";
  if (
    !Number.isFinite(core.signals.gpsConfidence) ||
    core.signals.gpsConfidence < 0.6
  )
    return "I'm not sure exactly where we are, so let's stay here together while we wait for help.";
  return null;
}

export function routeIssue(core: CoreState, route: RouteStop[]): string | null {
  const gate = navigationGate(core);
  if (gate) return gate;
  if (!route.length)
    return "I'll stay here with you while your family checks a familiar route for us to follow.";
  for (const stop of route) {
    const current = core.landmarks.find((l) => l.id === stop.id);
    if (
      !current ||
      !navigable(current) ||
      !current.photo.trim() ||
      !current.instruction.trim()
    )
      return "Let's stay here together while your family checks the next familiar place for us.";
    if (fingerprint(current) !== stop.fingerprint)
      return "It looks like something along the route has changed, so let's wait here while your family checks it for us.";
  }
  return null;
}

interface VoiceSession {
  phase: VoicePhase;
  context: string;
  line: string;
  lineId: number;
  speaking: boolean;
  listening: boolean;
  microphone:
    | "not-started"
    | "listening"
    | "unavailable"
    | "permission-needed"
    | "error"
    | "quiet";
  audio: "ready" | "speaking" | "muted" | "unavailable" | "blocked";
  route: RouteStop[];
  index: number;
  photoReady: boolean;
  photoEpoch: number;
  confirmed: string[];
  blocked: string | null;
  paused: boolean;
}
const initial = (): VoiceSession => ({
  phase: "idle",
  context: "",
  line: "",
  lineId: 0,
  speaking: false,
  listening: false,
  microphone: "not-started",
  audio: "ready",
  route: [],
  index: 0,
  photoReady: false,
  photoEpoch: 0,
  confirmed: [],
  blocked: null,
  paused: false,
});
export const useVoiceSession = create<VoiceSession>(() => initial());
const session = () => useVoiceSession.getState();
const core = () => useStore.getState();
const openIncident = (s: CoreState) =>
  !!s.incident && s.incident.stage !== "resolved";
export function speakLine(
  phase: VoicePhase,
  line: string,
  extra: Partial<VoiceSession> = {},
) {
  useVoiceSession.setState((s) => ({
    phase,
    line,
    lineId: s.lineId + 1,
    speaking: false,
    listening: false,
    ...extra,
  }));
}

function snapshotRoute(ids = useVoicePreferences.getState().routeIds): RouteStop[] {
  return ids.map((id) => {
    const landmark = core().landmarks.find((l) => l.id === id);
    return { id, fingerprint: landmark ? fingerprint(landmark) : "missing" };
  });
}

export function retrySupportLandmark(routeIds: string[], index: number) {
  const state = core();
  if (!openIncident(state) || !routeIds[index]) return false;
  const route = snapshotRoute(routeIds);
  const issue = routeIssue(state, route);
  if (issue) {
    speakLine("waiting", issue, { blocked: issue, photoReady: false });
    return false;
  }
  const confirmed = session().confirmed.filter((id) =>
    routeIds.slice(0, index).includes(id),
  );
  useVoiceSession.setState({ route, index, confirmed, photoReady: false, paused: false });
  showLandmark();
  return session().phase === "landmark";
}
export function restartSupport() {
  if (!openIncident(core())) return;
  speakLine(
    "calming",
    "I'll stay with you while we get some help, and we can look for a familiar place together whenever you're ready.",
    {
      route: snapshotRoute(),
      index: 0,
      confirmed: [],
      photoReady: false,
      blocked: null,
    },
  );
}

export function syncVoiceContext() {
  const s = core();
  const context = openIncident(s)
    ? `sos:${s.incident!.id}:${s.incident!.revision}`
    : s.mode === "CHECK_IN" && s.checkIn?.stage === "question"
      ? `check:${s.checkIn.id}:${s.checkIn.repeats}`
      : s.mode === "GUIDED_RETURN"
        ? `guide:${s.guideIndex}`
        : s.mode === "REORIENTATION" || s.mode === "CAREGIVER_HANDOVER"
          ? s.mode
          : "idle";
  if (session().context === context) {
    if (
      openIncident(s) &&
      ["landmark", "direction", "calming"].includes(session().phase)
    ) {
      const issue = routeIssue(s, session().route);
      if (issue && session().phase !== "calming")
        speakLine("waiting", issue, { blocked: issue, photoReady: false });
    }
    return;
  }
  useVoiceSession.setState({ context, photoReady: false, blocked: null });
  if (openIncident(s)) restartSupport();
  else if (context.startsWith("check:"))
    speakLine(
      "check-in",
      "How are you feeling? You can tell me what's on your mind, and if you'd like some help, just say so or hold the side button for three seconds.",
    );
  else if (s.mode === "GUIDED_RETURN") {
    const landmark = s.landmarks.filter(navigable)[s.guideIndex];
    useVoiceSession.setState({
      route: landmark
        ? [{ id: landmark.id, fingerprint: fingerprint(landmark) }]
        : [],
      index: 0,
    });
    showLandmark();
  } else if (context !== "idle")
    speakLine(
      "chat",
      "You can tell me if you're feeling unsure about where to go, and we'll ask your family for help together if you need it.",
    );
  else if (session().phase !== "idle")
    speakLine("idle", "I'm here with you.", {
      route: [],
      confirmed: [],
      index: 0,
    });
}

export function requestVoiceSOS() {
  const s = core();
  if (s.mode === "CHECK_IN" && !openIncident(s)) s.answerCheckIn("help");
  s.event("SOS", "Wearer requested urgent help by voice — simulated SOS");
  useCaregiverPopups
    .getState()
    .notify("SOS requested by voice", "Urgent help requested", true);
  syncVoiceContext();
}

export function currentLandmark(): Landmark | undefined {
  const stop = session().route[session().index];
  return stop ? core().landmarks.find((l) => l.id === stop.id) : undefined;
}

export function showLandmark() {
  const v = session(),
    s = core();
  if (!openIncident(s) && s.mode !== "GUIDED_RETURN") return;
  const issue = routeIssue(s, v.route);
  if (issue) {
    speakLine("waiting", issue, { blocked: issue, photoReady: false });
    return;
  }
  const landmark = currentLandmark();
  if (!landmark) {
    speakLine(
      "complete",
      "You're at the end of the route now, and I'll stay with you while your caregiver checks in to make sure you have the support you need.",
      { photoReady: false },
    );
    return;
  }
  // Ask only after the exact image has loaded. A different building is never
  // substituted when a photo is missing or its URL fails.
  speakLine("landmark", "", {
    photoReady: false,
    photoEpoch: v.photoEpoch + 1,
    blocked: null,
  });
}

export function recognitionLine(
  landmark: Pick<Landmark, "name" | "recognition">,
) {
  const name =
    landmark.name === "Home"
      ? "your home"
      : landmark.name.startsWith("the ")
        ? landmark.name
        : `the ${landmark.name.toLowerCase()}`;
  const detail = landmark.recognition
    ?.replace(/^Look for /, "")
    .replace(/\.$/, "");
  return detail
    ? `Can you see ${name}? You'll recognize it by ${detail}, and when you spot it, just press the button to let me know.`
    : `Can you see ${name}? Have a look at the picture, and when you spot the place, just press the button to let me know.`;
}
export function directionLine(landmark: Pick<Landmark, "instruction">) {
  if (storyPlaces.some((place) => place.instruction === landmark.instruction))
    return landmark.instruction;
  const instruction = landmark.instruction
    .replace(/\. Welcome home\.$/, "")
    .replace(/\.$/, "");
  return `That's the one, ${instruction.charAt(0).toLowerCase() + instruction.slice(1)}, and when you arrive, press the button again so I know you're there with me.`;
}

export function showingLandmarkPhoto(voice: Pick<VoiceSession, "phase" | "photoReady">) {
  return voice.photoReady && (voice.phase === "landmark" || voice.phase === "direction");
}

export function landmarkLoaded(epoch: number) {
  const v = session();
  if (v.phase !== "landmark" || v.photoEpoch !== epoch || v.photoReady) return;
  const issue = routeIssue(core(), v.route);
  if (issue) {
    speakLine("waiting", issue, { blocked: issue, photoReady: false });
    return;
  }
  const landmark = currentLandmark();
  if (!landmark) return;
  speakLine("landmark", recognitionLine(landmark), { photoReady: true });
}
export function landmarkFailed(epoch: number) {
  const { phase, photoEpoch } = session();
  if ((phase !== "landmark" && phase !== "direction") || photoEpoch !== epoch) return;
  const reason =
    "I'm having trouble showing you that picture, so let's stay here together while your family helps us with the next step.";
  speakLine("waiting", reason, { blocked: reason, photoReady: false });
}

export function confirmLandmark(source: "button" | "voice") {
  const v = session(),
    s = core();
  if (v.phase !== "landmark" || !v.photoReady) return false;
  if (!openIncident(s) && s.mode !== "GUIDED_RETURN") return false;
  const issue = routeIssue(s, v.route),
    landmark = currentLandmark();
  if (issue || !landmark) {
    speakLine(
      "waiting",
      issue || "Let's wait for your family to check the route.",
      { blocked: issue, photoReady: false },
    );
    return false;
  }
  useVoiceSession.setState({
    confirmed: [...v.confirmed, landmark.id],
  });
  if (!openIncident(s)) {
    useVoiceSession.setState({ photoReady: false });
    s.nextLandmark(landmark.id);
    syncVoiceContext();
    return true;
  }
  s.notifyCaregiver(
    `Voice companion: ${landmark.name} recognized by ${source} — SOS remains active; recognition does not establish safety`,
  );
  speakLine("direction", directionLine(landmark));
  return true;
}

export function nextSupportBeat() {
  const v = session();
  if (!openIncident(core()) || v.paused) return;
  if (v.phase === "direction")
    useVoiceSession.setState({ index: v.index + 1, photoReady: false });
  if (v.phase === "calming" || v.phase === "direction") showLandmark();
}

export function shortPress() {
  const v = session();
  if (v.phase === "landmark" && v.photoReady) {
    confirmLandmark("button");
    return;
  }
  if (v.phase === "waiting") {
    showLandmark();
    return;
  }
  if (v.phase === "check-in") {
    speakLine(
      "check-in",
      "How are you feeling? Let me know if you're comfortable or if you'd like some help, and you can always hold the side button for three seconds to ask for urgent support.",
    );
    return;
  }
  if (openIncident(core())) {
    speakLine(
      v.phase === "idle" ? "calming" : v.phase,
      "I've asked for help and I'll stay with you while we wait, so feel free to talk to me or hold the button again if you need urgent support.",
    );
  } else
    speakLine(
      "chat",
      `Hello, it's ${core().settings.companionName}, and I'm happy to keep you company. How are you feeling today?`,
    );
}

export function receiveVoice(text: string, confidence = 1) {
  const v = session();
  if (v.paused || v.phase === "idle") return;
  if (!Number.isFinite(confidence) || confidence < 0.55) {
    speakLine(
      v.phase,
      "I didn't quite catch what you said, so would you mind saying it again or using the side button? You can hold it for three seconds if you need urgent help.",
    );
    return;
  }
  const intent = interpretVoice(text, v.phase);
  if (intent === "help") {
    requestVoiceSOS();
    return;
  }
  if (intent === "yes" && v.phase === "landmark") {
    confirmLandmark("voice");
    return;
  }
  if (intent === "no" && ["landmark", "direction"].includes(v.phase)) {
    const line =
      "That's all right, we can stay here together until you're sure which place it is, and you can press the button whenever you'd like another look at the picture.";
    core().notifyCaregiver(
      "Voice companion: landmark not recognized — directions paused; SOS remains active",
    );
    speakLine("waiting", line, { blocked: line, photoReady: false });
    return;
  }
  if (intent === "yes" && v.phase === "check-in" && !openIncident(core())) {
    core().answerCheckIn("okay");
    speakLine(
      "idle",
      "Thank you for letting me know how you're feeling, and whenever you'd like a little company you can press the button to talk with me.",
    );
    return;
  }
  if (intent === "repeat") {
    speakLine(v.phase, v.line || "I'm here with you. Take your time.");
    return;
  }
  speakLine(
    v.phase,
    v.phase === "check-in"
      ? "How are you feeling right now, and is there anything you'd like me to help you with?"
      : "We can take our time together, and if you're feeling lost or would like some help, just tell me or hold the button for three seconds.",
  );
}

export function prepareChurch() {
  if (core().landmarks.some((l) => l.id === CHURCH_ID)) return;
  core().saveLandmark({
    id: CHURCH_ID,
    name: "the little stone church",
    photo: `${import.meta.env.BASE_URL}story/church-landmark-v1.png`,
    instruction:
      "Follow the pedestrian path toward the church's green entrance. Stop at the entrance and wait for your caregiver.",
    recognition: "Look for the square bell tower and the green arched door.",
    approved: false,
    enabled: true,
    notes:
      "Fictional generated landmark for a staged route. Requires separate navigation review. No real location assertion.",
  });
}
