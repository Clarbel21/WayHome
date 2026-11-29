import { create } from "zustand";
import { persist } from "zustand/middleware";
import { nearestDemoPoliceStation } from "./zone/demoPolice";
import {
  withScenarioPriority,
  clearSignals,
  unknownInputs,
  inferWear,
  wearPreset,
  evaluateSignals,
  scenarioMode,
  scenarioPresets,
  verificationBlockers,
  type Attachment,
  type WearStatus,
  type WearInputs,
  type SafetySignals,
  type Scenario,
  type Incident,
} from "./services/safety";
export type Mode =
  | "NORMAL"
  | "CHECK_IN"
  | "GUIDED_RETURN"
  | "REORIENTATION"
  | "CAREGIVER_HANDOVER"
  | "EMERGENCY_SIMULATED";
export type Event =
  | "WALK"
  | "CHECK"
  | "LOST"
  | "GUIDE"
  | "OKAY"
  | "HELP"
  | "POLICE"
  | "SOS"
  | "REMOVE"
  | "DISCONNECT";
export interface Landmark {
  id: string;
  name: string;
  instruction: string;
  photo: string;
  photoId?: string;
  sourceMemoryId?: string;
  approved: boolean;
  enabled?: boolean;
  memoryApproved?: boolean;
  recognition?: string;
  spokenCue?: string;
  gridPosition?: number;
  visibility?: "day" | "night" | "both";
  salience?: "low" | "medium" | "high";
  familiarity?: string;
  notes?: string;
}
export const navigable = (l: Landmark) => l.approved && l.enabled !== false;
export const DEFAULT_COMPANION_NAME = "Sprout";
export function validCompanionName(value: string): string | null {
  const name = value.trim();
  return name && Array.from(name).length <= 24 && !/\p{Cc}/u.test(name)
    ? name
    : null;
}
export interface EmergencySnapshot {
  routePosition?: number;
  policeStation?: string;
  policePromptDismissed?: boolean;
  falseAlarm?: boolean;
  wearer: string;
  location: string;
  time: number;
  safetyStatus: string;
  reason: string;
  kind: "sos" | "police";
  incidentId?: string;
  resolvedAt?: number;
  resolvedBy?: string;
  acknowledgedAt?: number;
  acknowledgedBy?: string;
}

export const SOS_SAFETY = { waitMs: 5 * 60_000, requiredHolds: 3 } as const;

export function sosPoliceDeadline(incident: Incident | null) {
  const rule = incident?.sosSafety;
  return incident?.stage === "active" &&
    incident.demoPoliceCalledAt === undefined &&
    rule &&
    !rule.caregiverResponded &&
    rule.holds >= SOS_SAFETY.requiredHolds
    ? rule.deadline
    : null;
}

function recordSosResponse(incident: Incident): Incident;
function recordSosResponse(incident: Incident | null): Incident | null;
function recordSosResponse(incident: Incident | null) {
  return incident?.sosSafety
    ? { ...incident, sosSafety: { ...incident.sosSafety, caregiverResponded: true as const } }
    : incident;
}
export function simulatedLocation(position: number) {
  const locations = [
    [1.3015, 103.819],
    [1.3024, 103.8198],
    [1.3034, 103.8202],
    [1.304, 103.8213],
    [1.3035, 103.8225],
    [1.3025, 103.8231],
    [1.3018, 103.8236],
  ];
  const [lat, lng] = locations[Math.max(0, Math.min(6, Math.round(position)))];
  return `Fictional route point ${Math.round(position) + 1}/7 · ${lat.toFixed(4)}, ${lng.toFixed(4)} (simulated)`;
}
export interface Alert {
  id: string;
  title: string;
  time: number;
  read: boolean;
  urgent: boolean;
  emergency?: EmergencySnapshot;
}
export const samples = [
  "/images/home.svg",
  "/images/bakery.svg",
  "/images/garden.svg",
  "/images/library.svg",
];
export const initialLandmarks: Landmark[] = [
  {
    id: "garden",
    name: "Community garden",
    instruction: "Walk toward the green garden gate.",
    photo: samples[2],
    recognition: "Look for the green arch with flowers over the gate.",
    approved: true,
  },
  {
    id: "bakery",
    name: "Neighborhood bakery",
    instruction: "Continue to the bakery with the peach door.",
    photo: samples[1],
    recognition:
      "Look for the red-and-white striped awning and the peach door.",
    approved: true,
  },
  {
    id: "library",
    name: "Local library",
    instruction: "Turn toward the library entrance.",
    photo: samples[3],
    recognition: "Look for the white columns and wide stone steps.",
    approved: true,
  },
  {
    id: "home",
    name: "Home",
    instruction: "Your front door is just ahead. Welcome home.",
    photo: samples[0],
    recognition: "Look for the blue gate and the red roof.",
    approved: true,
  },
];
export const status: Record<Mode, string> = {
  NORMAL: "No active alerts",
  CHECK_IN: "Check-in Needed",
  GUIDED_RETURN: "Guidance Active",
  REORIENTATION: "Check-in Needed",
  CAREGIVER_HANDOVER: "Caregiver Assistance Requested",
  EMERGENCY_SIMULATED: "Simulated SOS",
};
export const messages = (name: string): Record<Mode, string> => ({
  NORMAL: `Hi! I'm ${name}.`,
  CHECK_IN: "How are you feeling?",
  GUIDED_RETURN: "I'll guide you home.",
  REORIENTATION: "I'm here with you.",
  CAREGIVER_HANDOVER: "Shall we call family?",
  EMERGENCY_SIMULATED: "I asked for help · Demo",
});
export function transition(current: Mode, event: Event): Mode {
  if (current === "EMERGENCY_SIMULATED") return current;
  const targets: Record<Event, Mode> = {
    WALK: "NORMAL",
    CHECK: "CHECK_IN",
    LOST: "REORIENTATION",
    GUIDE: "GUIDED_RETURN",
    OKAY: "NORMAL",
    HELP: "CAREGIVER_HANDOVER",
    SOS: "EMERGENCY_SIMULATED",
    POLICE: "EMERGENCY_SIMULATED",
    REMOVE: current,
    DISCONNECT: current === "NORMAL" ? "CHECK_IN" : current,
  };
  return targets[event];
}
export interface CheckIn {
  id: string;
  stage: "question" | "help_options" | "answered" | "unresolved";
  repeats: number;
  deadline: number | null;
  response?: "okay" | "help";
  source?: "wearer" | "caregiver";
  respondedAt?: number;
  unresolvedAt?: number;
}
/** People the wearer can call from the watch (Call → pick a face). */
export interface FamilyContact {
  id: string;
  name: string;
  relation: string;
  /** Soft tile colour for the face circle (watch + phone). */
  color: string;
  /** G4: caregiver-written line shown after a Faces answer. */
  memoryLine?: string;
  /** G4: IndexedDB media id for an uploaded portrait. */
  photoId?: string;
}
/** G4: one caregiver-written card override. Empty fields fall back to the built-in set. */
export interface GameCardEdit {
  memoryLine?: string;
  photoId?: string;
}
export interface GameEdits {
  /** G1 landmarks: garden, bakery, library, home. */
  places: Record<string, GameCardEdit>;
  /** G3 happy places: beach, bench, market, kitchen. */
  happyPlaces: Record<string, GameCardEdit>;
}
export const emptyGameEdits = (): GameEdits => ({
  places: {},
  happyPlaces: {},
});
/** Watch lines stay short enough for one calm screen (≤ 8 words, ≤ 64 chars). */
export function validWatchLine(line: string) {
  const clean = line.trim();
  return (
    clean.length > 0 &&
    clean.length <= 64 &&
    clean.split(/\s+/).filter(Boolean).length <= 8
  );
}
// Order matters: the ESP32 compiles the same three names in this order
// (firmware/wayhome-watch/watch_ui.cpp CALL_CONTACTS), indexed by 0x0B.
export const initialFamily: FamilyContact[] = [
  { id: "jamie", name: "Jamie", relation: "Daughter", color: "#f3e5d8" },
  { id: "sam", name: "Sam", relation: "Son", color: "#dcece5" },
  { id: "mei", name: "Mei", relation: "Sister", color: "#e3e1f4" },
];
export interface FamilyRequest {
  id: string;
  /** Who the wearer chose to call (FamilyContact.id); none = the caregiver. */
  contactId?: string;
  /** Call lane C2: nobody answered (declined or rang out). Try someone else. */
  missedAt?: number;
  status: "waiting" | "acknowledged" | "responded";
  requestedAt: number;
  acknowledgedAt?: number;
  respondedAt?: number;
}
export type ExperienceMode = "normal" | "focus" | "dialogue";
interface Settings {
  repeatCheckInSeconds: number;
  nonurgentCheckInSeconds: number;
  checkInTimeoutSeconds: number;
  checkInNotify: boolean;
  companionName: string;
  /** Setup: family ids shown on the watch Call screen. Empty = all three. */
  callFamilyIds: string[];
  wearer: string;
  caregiver: string;
  emergency: string;
  voice: boolean;
  notifications: boolean;
  largeText: boolean;
  reducedMotion: boolean;
  experienceMode: ExperienceMode;
}
interface State {
  recordActivity: (title: string) => void;
  guidanceActive: boolean;
  cancelGuidance: () => void;
  backToHome: () => void;
  closeDemo: () => void;
  dismissAcknowledgment: () => void;
  familyContacts: FamilyContact[];
  /** G4: caregiver edits to Game cards, persisted with the main store. */
  gameEdits: GameEdits;
  /** G4: edit one of the three fixed Call/Faces people. */
  updateFamilyContact: (
    id: string,
    patch: {
      name?: string;
      relation?: string;
      memoryLine?: string;
      photoId?: string | null;
    },
  ) => boolean;
  /** G4: edit a G1 or G3 card's memory line and optional photo. */
  updateGameCard: (
    group: keyof GameEdits,
    id: string,
    patch: { memoryLine?: string; photoId?: string | null },
  ) => boolean;
  /** Call → pick a face → ask that person (same path as "Call family"). */
  callContact: (contactId: string) => void;
  /** Call lane C2: the caregiver phone answers the ringing call (demo). */
  answerFamilyCall: () => void;
  /** Call lane C2: declined on the phone, or no answer after CALL_RING_MS. */
  missFamilyCall: () => void;
  checkIn: CheckIn | null;
  checkInHistory: CheckIn[];
  /**
   * Set when a caregiver asks for a check-in while the watch is offline.
   * An offline watch cannot receive the question, so the request waits here
   * and is delivered as a normal check-in the next time the watch connects.
   */
  queuedCheckIn: number | null;
  familyRequest: FamilyRequest | null;
  interactionNote: string;
  returnToCheckIn: () => void;
  answerCheckIn: (
    answer: "okay" | "help",
    source?: "wearer" | "caregiver",
  ) => void;
  chooseAssistance: (
    choice: "home" | "family" | "confused" | "unrecognized",
  ) => void;
  checkInTimeout: (id: string, now?: number) => void;
  respondFamily: (id: string, response: "acknowledge" | "respond") => void;
  mode: Mode;
  connected: boolean;
  worn: boolean; // Derived compatibility gate; never a guaranteed wear claim.
  attachment: Attachment;
  wearStatus: WearStatus;
  wearInputs: WearInputs;
  wearObservedAt: number | null;
  signals: SafetySignals;
  incident: Incident | null;
  reviewedIncident: { id: string; revision: number } | null;
  resolveIncident: (
    id: string,
    revision: number,
    personConfirmed: boolean,
  ) => boolean;
  setAttachment: (attachment: Attachment) => void;
  observeWear: (inputs: WearInputs) => void;
  setConnection: (connected: boolean) => void;
  setSignals: (patch: Partial<SafetySignals>) => void;
  simulateScenario: (scenario: Scenario) => void;
  verifyIncident: (
    id: string,
    revision: number,
    personConfirmed: boolean,
  ) => boolean;
  battery: number;
  position: number;
  guideIndex: number;
  lastCheck: number;
  alerts: Alert[];
  landmarks: Landmark[];
  settings: Settings;
  event: (event: Event, reason?: string, policeStation?: string) => void;
  dismissSosPolicePrompt: (alertId: string) => void;
  falseAlarm: (alertId: string) => void;
  checkSosDeadline: () => void;
  advanceSosClock: (minutes: number) => void;
  /** Add one line to the caregiver's Updates (for add-on modules). */
  notifyCaregiver: (title: string, urgent?: boolean) => void;
  acknowledgeEmergency: (id: string) => void;
  resetEmergency: (note?: string) => void;
  saveCompanionName: (name: string) => boolean;
  /** Setup: choose which G4 people the wearer can call. */
  saveCallFamily: (ids: string[]) => boolean;
  move: () => void;
  nextLandmark: (expectedId?: string) => void;
  /** The landmark the wearer said they couldn't see, so they can say "I see it now". */
  missedLandmark: { id: string; index: number; position: number } | null;
  seeItNow: () => void;
  resetRoute: () => void;
  reset: (options?: { preserveContent: true }) => void;
  read: (id?: string) => void;
  saveLandmark: (landmark: Landmark) => void;
  deleteLandmark: (id: string) => void;
  settingsUpdate: (patch: Partial<Settings>) => void;
  setExperienceMode: (
    mode: ExperienceMode,
    source?: "caregiver" | "wearer",
  ) => void;
}
function landmarkUpdate(s: State, landmarks: Landmark[]): Partial<State> {
  const target = s.landmarks.filter(navigable)[s.guideIndex]?.id;
  const guideIndex = landmarks
    .filter(navigable)
    .findIndex((l) => l.id === target);
  return {
    landmarks,
    guideIndex: Math.max(0, guideIndex),
    ...(s.mode === "GUIDED_RETURN" && target !== undefined && guideIndex < 0
      ? {
          mode: "REORIENTATION",
          interactionNote:
            "This landmark was withdrawn. Directions have stopped. Please contact your family.",
        }
      : {}),
  };
}
const defaults = () => ({
  familyContacts: initialFamily,
  gameEdits: emptyGameEdits(),
  guidanceActive: false,
  checkIn: null as CheckIn | null,
  checkInHistory: [] as CheckIn[],
  queuedCheckIn: null as number | null,
  familyRequest: null as FamilyRequest | null,
  interactionNote: "",
  mode: "NORMAL" as Mode,
  connected: true,
  worn: true,
  attachment: "wristwatch" as Attachment,
  wearStatus: "likely_worn" as WearStatus,
  wearInputs: wearPreset("wristwatch", "likely_worn"),
  wearObservedAt: Date.now(),
  signals: { ...clearSignals },
  incident: null as Incident | null,
  reviewedIncident: null as { id: string; revision: number } | null,
  battery: 86,
  position: 0,
  guideIndex: 0,
  missedLandmark: null as {
    id: string;
    index: number;
    position: number;
  } | null,
  lastCheck: Date.now(),
  alerts: [] as Alert[],
});
const titles: Record<Event, string> = {
  WALK: "Normal walk started",
  CHECK: "Gentle check-in requested",
  LOST: "Unusual route event · reorientation started",
  GUIDE: "Guided return started",
  OKAY: "Wearer confirmed they are okay",
  HELP: "Wearer requested caregiver assistance",
  SOS: "Simulated SOS · help request received",
  POLICE: "Simulated police notification · no police were contacted",
  REMOVE:
    "Wearable removal indicated · simulated inference, caregiver review requested",
  DISCONNECT: "Device disconnected",
};
// Feature modules (e.g. the safe-zone simulation) register here to clear their own
// simulated state when the demo is reset.
export const resetListeners = new Set<() => void>();
export const useStore = create<State>()(
  persist(
    (set, get) => ({
      ...defaults(),
      landmarks: initialLandmarks,
      settings: {
        repeatCheckInSeconds: 30,
        nonurgentCheckInSeconds: 60,
        checkInTimeoutSeconds: 30,
        checkInNotify: true,
        companionName: DEFAULT_COMPANION_NAME,
        callFamilyIds: [],
        wearer: "Alex Chen",
        caregiver: "Jamie Chen",
        emergency: "Morgan Chen",
        voice: false,
        notifications: true,
        largeText: false,
        reducedMotion: false,
        experienceMode: "normal",
      },
      recordActivity: (title) =>
        set((s) => ({
          alerts: [
            {
              id: crypto.randomUUID(),
              title,
              time: Date.now(),
              read: false,
              urgent: false,
            },
            ...s.alerts,
          ].slice(0, 100),
        })),
      dismissAcknowledgment: () => set({ interactionNote: "" }),
      cancelGuidance: () => {
        const s = get();
        if (
          s.mode === "EMERGENCY_SIMULATED" ||
          (s.incident && s.incident.stage !== "resolved") ||
          (!s.guidanceActive && s.mode !== "GUIDED_RETURN")
        )
          return;
        const mode =
          s.familyRequest && s.familyRequest.status !== "responded"
            ? "CAREGIVER_HANDOVER"
            : scenarioMode(s.signals) ||
              (verificationBlockers(s).length ||
              s.checkIn?.stage === "unresolved"
                ? "CHECK_IN"
                : "NORMAL");
        set({
          guidanceActive: false,
          mode,
          interactionNote:
            "Guidance cancelled. Your caregiver can help with any remaining concern.",
          alerts: [
            {
              id: crypto.randomUUID(),
              title: "Guidance cancelled by wearer",
              time: Date.now(),
              read: false,
              urgent: false,
            },
            ...s.alerts,
          ].slice(0, 100),
        });
      },
      // Wearer exit from screens without their own back button (a waiting
      // family request, or reorientation when they are not lost after all).
      // Emergency stays until the caregiver resolve flow completes.
      backToHome: () => {
        const s = get();
        if (
          s.mode === "EMERGENCY_SIMULATED" ||
          (s.incident && s.incident.stage !== "resolved")
        )
          return;
        const cancelledRequest =
          !!s.familyRequest && s.familyRequest.status !== "responded";
        const mode =
          scenarioMode(s.signals) ||
          (verificationBlockers(s).length || s.checkIn?.stage === "unresolved"
            ? "CHECK_IN"
            : "NORMAL");
        set({
          guidanceActive: false,
          missedLandmark: s.mode === "REORIENTATION" ? null : s.missedLandmark,
          familyRequest: cancelledRequest ? null : s.familyRequest,
          mode,
          interactionNote: "",
          alerts: [
            {
              id: crypto.randomUUID(),
              title: cancelledRequest
                ? "Family request cancelled by wearer"
                : "Wearer returned to the watch home",
              time: Date.now(),
              read: false,
              urgent: false,
            },
            ...s.alerts,
          ].slice(0, 100),
        });
      },
      closeDemo: () => {
        const s = get();
        s.cancelGuidance();
        set({
          checkIn: s.checkIn ? { ...s.checkIn, deadline: null } : null,
          interactionNote: "",
        });
      },
      returnToCheckIn: () => {
        const s = get();
        if (s.mode !== "CHECK_IN" || s.checkIn?.stage !== "help_options")
          return;
        set({
          checkIn: {
            ...s.checkIn,
            stage: "question",
            response: undefined,
            respondedAt: undefined,
            source: undefined,
            deadline: Date.now() + s.settings.checkInTimeoutSeconds * 1000,
          },
          interactionNote: "",
        });
      },
      answerCheckIn: (answer, source = "wearer") => {
        const s = get();
        if (
          s.mode === "EMERGENCY_SIMULATED" ||
          (s.incident && s.incident.stage !== "resolved")
        )
          return;
        const duplicate =
          s.checkIn?.response === answer &&
          s.checkIn.source === source &&
          s.checkIn.stage ===
            (answer === "help" ? "help_options" : "answered") &&
          (answer === "help" ||
            Date.now() - (s.checkIn.respondedAt ?? 0) < 750);
        if (duplicate && (answer === "help" || s.mode === "NORMAL")) return;
        if (!duplicate) {
          const record: CheckIn = {
            ...(s.checkIn ?? { id: crypto.randomUUID(), repeats: 0 }),
            stage: answer === "help" ? "help_options" : "answered",
            deadline: null,
            response: answer,
            source,
            respondedAt: Date.now(),
          };
          set({
            checkIn: record,
            checkInHistory: [record, ...s.checkInHistory].slice(0, 100),
          });
        }
        if (answer === "okay") {
          s.event(
            "OKAY",
            source === "caregiver"
              ? "Caregiver reviewed check-in — safety conditions checked separately"
              : undefined,
          );
          set({
            interactionNote:
              get().mode === "NORMAL"
                ? "Thank you for telling me. I'm here with you."
                : "Thank you for telling me. Your caregiver still needs to review the safety concern.",
          });
        } else {
          set({ interactionNote: "Let's take one step together." });
        }
      },
      chooseAssistance: (choice) => {
        const s = get();
        if (
          s.mode === "EMERGENCY_SIMULATED" ||
          (s.incident && s.incident.stage !== "resolved")
        )
          return;
        set({
          checkIn: s.checkIn
            ? { ...s.checkIn, deadline: null, stage: "answered" }
            : null,
        });
        if (choice === "family") {
          s.event("HELP");
        } else if (choice === "home") {
          s.event("GUIDE");
          set({
            interactionNote:
              get().mode === "GUIDED_RETURN"
                ? "These are simulated directions. Look for one familiar place at a time."
                : "Guidance is paused while your caregiver reviews the current concern. I can't confirm the route.",
          });
        } else {
          const missed =
            choice === "unrecognized" && s.mode === "GUIDED_RETURN"
              ? s.landmarks.filter(navigable)[s.guideIndex]
              : undefined;
          s.event(
            "LOST",
            choice === "unrecognized"
              ? "Landmark not recognized — guidance stopped"
              : "Wearer asked for calm support",
          );
          set({
            interactionNote:
              choice === "unrecognized"
                ? "That's okay. We'll stop these directions. Your family can help."
                : "It's okay to feel unsure. Take your time. I'm here with you.",
            missedLandmark:
              missed && get().mode === "REORIENTATION"
                ? { id: missed.id, index: s.guideIndex, position: s.position }
                : null,
          });
        }
      },
      seeItNow: () => {
        const s = get();
        const missed = s.missedLandmark;
        if (s.mode !== "REORIENTATION" || !missed) return;
        const approved = s.landmarks.filter(navigable);
        if (approved[missed.index]?.id !== missed.id) {
          set({ missedLandmark: null });
          return;
        }
        s.event(
          "GUIDE",
          "Wearer spotted the landmark after all — guidance resumed",
        );
        if (get().mode !== "GUIDED_RETURN") return;
        // Pick up where the walk stopped, then count the landmark as seen.
        set({ guideIndex: missed.index, position: missed.position });
        get().nextLandmark(missed.id);
      },
      checkInTimeout: (id, now = Date.now()) => {
        const s = get(),
          c = s.checkIn;
        if (
          !c ||
          c.id !== id ||
          c.stage !== "question" ||
          c.deadline === null ||
          now < c.deadline ||
          s.mode !== "CHECK_IN" ||
          (s.incident && s.incident.stage !== "resolved")
        )
          return;
        if (c.repeats === 0) {
          set({
            checkIn: {
              ...c,
              repeats: 1,
              deadline: now + s.settings.repeatCheckInSeconds * 1000,
            },
            interactionNote:
              "I'm here with you. When you're ready, tell me how you feel.",
            alerts: [
              {
                id: crypto.randomUUID(),
                title: "Repeated check-in — primary caregiver review requested",
                time: now,
                read: false,
                urgent: false,
              },
              ...s.alerts,
            ].slice(0, 100),
          });
        } else {
          const unresolved: CheckIn = {
            ...c,
            stage: "unresolved",
            unresolvedAt: now,
            deadline: null,
          };
          set({
            checkIn: unresolved,
            checkInHistory: [unresolved, ...s.checkInHistory].slice(0, 100),
            alerts: [
              {
                id: crypto.randomUUID(),
                title:
                  "Unresolved check-in — no response after one gentle repeat",
                time: now,
                read: false,
                urgent: false,
              },
              ...s.alerts,
            ].slice(0, 100),
            interactionNote: "You can answer whenever you're ready.",
          });
          if (s.settings.checkInNotify)
            get().event(
              "HELP",
              "Simulated caregiver notification — unresolved check-in",
            );
        }
      },
      callContact: (contactId) => {
        const s = get();
        if (!s.familyContacts.some((c) => c.id === contactId)) return;
        // "No answer — try Jamie?": a missed call ends; ring the next person.
        if (s.familyRequest?.missedAt && s.familyRequest.status !== "responded") {
          set({
            familyRequest: {
              id: crypto.randomUUID(),
              status: "waiting",
              requestedAt: Date.now(),
              contactId,
            },
          });
          return;
        }
        s.chooseAssistance("family");
        const req = get().familyRequest;
        if (req && req.status !== "responded" && !req.contactId)
          set({ familyRequest: { ...req, contactId } });
      },
      answerFamilyCall: () => {
        const req = get().familyRequest;
        if (!req || req.status === "responded" || req.missedAt) return;
        if (req.status === "waiting") get().respondFamily(req.id, "acknowledge");
        get().respondFamily(req.id, "respond");
      },
      missFamilyCall: () => {
        const s = get(),
          req = s.familyRequest;
        if (!req || req.status === "responded" || req.missedAt) return;
        const who = requestContact(s)?.name ?? s.settings.caregiver;
        set({
          familyRequest: { ...req, missedAt: Date.now() },
          alerts: [
            {
              id: crypto.randomUUID(),
              title: `Missed call to ${who} — simulation`,
              time: Date.now(),
              read: false,
              urgent: false,
            },
            ...s.alerts,
          ].slice(0, 100),
        });
      },
      respondFamily: (id, response) => {
        const s = get(),
          request = s.familyRequest;
        if (
          !request ||
          request.id !== id ||
          request.status === "responded" ||
          (response === "acknowledge" && request.status !== "waiting") ||
          (response === "respond" && request.status !== "acknowledged")
        )
          return;
        set({
          familyRequest: {
            ...request,
            status: response === "acknowledge" ? "acknowledged" : "responded",
            ...(response === "acknowledge"
              ? { acknowledgedAt: Date.now() }
              : { respondedAt: Date.now() }),
          },
          alerts: [
            {
              id: crypto.randomUUID(),
              title:
                response === "acknowledge"
                  ? "Caregiver acknowledged family request — simulation"
                  : "Caregiver responded — simulation; no real call made",
              time: Date.now(),
              read: false,
              urgent: false,
            },
            ...s.alerts,
          ].slice(0, 100),
        });
      },
      event: (event, reason, policeStation) => {
        const current = get();
        const openIncident = current.incident?.stage !== "resolved" ? current.incident : null;
        if (event === "POLICE" && openIncident?.demoPoliceCalledAt !== undefined) return;
        if (
          (current.mode === "EMERGENCY_SIMULATED" ||
            (current.incident && current.incident.stage !== "resolved")) &&
          !["SOS", "POLICE", "REMOVE", "DISCONNECT"].includes(event)
        )
          return;
        if (
          event === "HELP" &&
          current.familyRequest &&
          current.familyRequest.status !== "responded"
        ) {
          set({ mode: "CAREGIVER_HANDOVER" });
          return;
        }
        const incidentId = openIncident?.id ?? crypto.randomUUID();
        const now = Date.now();
        const priorSos = event === "SOS"
          ? current.alerts.find((alert) =>
              alert.emergency?.incidentId === incidentId && alert.emergency.kind === "sos",
            )?.emergency
          : undefined;
        const rule = openIncident?.sosSafety;
        const sosSafety = event === "SOS"
          ? rule
            ? { ...rule, holds: rule.holds + Number(now <= rule.deadline) }
            : priorSos ? undefined : { deadline: now + SOS_SAFETY.waitMs, holds: 1 }
          : recordSosResponse(openIncident)?.sosSafety;
        set((s) => ({
          ...(event !== "LOST" ? { missedLandmark: null } : {}),
          ...(["GUIDE", "OKAY", "LOST", "HELP"].includes(event) &&
          s.mode !== "EMERGENCY_SIMULATED"
            ? { guidanceActive: event === "GUIDE" }
            : {}),
          ...(event === "CHECK" && s.mode !== "EMERGENCY_SIMULATED"
            ? s.connected
              ? {
                  checkIn: {
                    id: crypto.randomUUID(),
                    stage: "question" as const,
                    repeats: 0,
                    deadline:
                      Date.now() + s.settings.checkInTimeoutSeconds * 1000,
                  },
                  queuedCheckIn: null,
                  interactionNote: "",
                }
              : { queuedCheckIn: Date.now() }
            : {}),
          ...(["SOS", "POLICE", "WALK", "GUIDE", "LOST", "HELP"].includes(event)
            ? {
                checkIn: s.checkIn ? { ...s.checkIn, deadline: null } : null,
                interactionNote: "",
              }
            : {}),
          ...(event === "HELP" && s.mode !== "EMERGENCY_SIMULATED"
            ? {
                familyRequest:
                  s.familyRequest && s.familyRequest.status !== "responded"
                    ? s.familyRequest
                    : {
                        id: crypto.randomUUID(),
                        status: "waiting" as const,
                        requestedAt: Date.now(),
                      },
              }
            : {}),
          ...(!["OKAY", "WALK"].includes(event)
            ? { reviewedIncident: null }
            : {}),
          ...(event === "OKAY" &&
          !verificationBlockers(s).length &&
          s.incident?.stage === "resolved"
            ? {
                incident: { ...s.incident, deviceReviewPending: false },
                reviewedIncident: null,
              }
            : {}),
          mode: withScenarioPriority(
            s.incident && s.incident.stage !== "resolved"
              ? "EMERGENCY_SIMULATED"
              : s.familyRequest &&
                  s.familyRequest.status !== "responded" &&
                  !["SOS", "POLICE"].includes(event)
                ? "CAREGIVER_HANDOVER"
                : transition(s.mode, event) === "NORMAL"
                  ? verificationBlockers(s).length ||
                    s.checkIn?.stage === "unresolved" ||
                    (s.familyRequest && s.familyRequest.status !== "responded")
                    ? scenarioMode(s.signals) ||
                      (s.familyRequest && s.familyRequest.status !== "responded"
                        ? "CAREGIVER_HANDOVER"
                        : "CHECK_IN")
                    : "NORMAL"
                  : event === "GUIDE" &&
                      (s.signals.gpsConfidence < 0.6 ||
                        !s.connected ||
                        s.wearStatus !== "likely_worn")
                    ? "CHECK_IN"
                    : transition(s.mode, event),
            s.signals,
          ),
          ...(["SOS", "POLICE"].includes(event)
            ? {
                incident: {
                  id: incidentId,
                  revision: (s.incident?.revision || 0) + 1,
                  stage: "active" as const,
                  sosSafety,
                  ...(event === "POLICE" && policeStation
                    ? { demoPoliceCalledAt: now }
                    : {}),
                },
              }
            : {}),
          ...(event === "WALK" && s.mode !== "EMERGENCY_SIMULATED"
            ? { position: 0, guideIndex: 0 }
            : {}),
          ...(event === "LOST" && s.mode !== "EMERGENCY_SIMULATED"
            ? { position: 2 }
            : {}),
          ...(event === "GUIDE" && s.mode !== "EMERGENCY_SIMULATED"
            ? { guideIndex: 0 }
            : {}),
          ...(event === "OKAY" && s.mode !== "EMERGENCY_SIMULATED"
            ? { lastCheck: Date.now() }
            : {}),
          ...(event === "REMOVE"
            ? {
                wearInputs: wearPreset(s.attachment, "not_worn"),
                wearStatus: (s.connected
                  ? "not_worn"
                  : "unknown") as WearStatus,
                worn: false,
                wearObservedAt: Date.now(),
              }
            : {}),
          ...(event === "DISCONNECT"
            ? {
                connected: false,
                wearStatus: "unknown" as WearStatus,
                worn: false,
              }
            : {}),
          alerts: [
            {
              id: crypto.randomUUID(),
              title:
                (event === "POLICE" && policeStation
                  ? `${titles.POLICE} · ${policeStation}`
                  : ["SOS", "POLICE"].includes(event)
                  ? titles[event]
                  : reason || titles[event]) +
                (s.mode === "EMERGENCY_SIMULATED" &&
                !["SOS", "POLICE", "REMOVE", "DISCONNECT"].includes(event)
                  ? " · S5 remains active"
                  : ""),
              time: Date.now(),
              read: false,
              urgent: [
                "SOS",
                "POLICE",
                "REMOVE",
                "DISCONNECT",
                "HELP",
              ].includes(event),
              ...(["SOS", "POLICE"].includes(event)
                ? {
                    emergency: {
                      incidentId,
                      wearer: s.settings.wearer,
                      location: simulatedLocation(s.position),
                      routePosition: s.position,
                      ...(event === "SOS" && priorSos
                        ? {
                            acknowledgedAt: priorSos.acknowledgedAt,
                            acknowledgedBy: priorSos.acknowledgedBy,
                            policePromptDismissed: priorSos.policePromptDismissed,
                          }
                        : {}),
                      ...(event === "POLICE" && policeStation ? { policeStation } : {}),
                      time: Date.now(),
                      safetyStatus: status.EMERGENCY_SIMULATED,
                      reason:
                        reason?.trim().slice(0, 240) ||
                        (event === "SOS"
                          ? "Wearer activated simulated SOS"
                          : "Caregiver requested simulated police notification"),
                      kind:
                        event === "SOS"
                          ? ("sos" as const)
                          : ("police" as const),
                    },
                  }
                : {}),
            },
            ...s.alerts,
          ].slice(0, 100),
        }));
        if (event === "SOS") get().checkSosDeadline();
      },
      notifyCaregiver: (title, urgent = false) =>
        set((s) => ({
          alerts: [
            {
              id: crypto.randomUUID(),
              title,
              time: Date.now(),
              read: false,
              urgent,
            },
            ...s.alerts,
          ].slice(0, 100),
        })),
      dismissSosPolicePrompt: (alertId) =>
        set((s) => {
          const current = s.alerts.find((alert) => alert.id === alertId)?.emergency;
          if (current?.kind !== "sos" || current.resolvedAt) return s;
          return {
            ...(current.incidentId === s.incident?.id
              ? { incident: recordSosResponse(s.incident) }
              : {}),
            alerts: s.alerts.map((alert) =>
              alert.emergency?.kind === "sos" &&
              (alert.id === alertId ||
                (current.incidentId && alert.emergency.incidentId === current.incidentId))
                ? { ...alert, emergency: { ...alert.emergency, policePromptDismissed: true } }
                : alert,
            ),
          };
        }),
      acknowledgeEmergency: (id) =>
        set((s) => {
          const current = s.alerts.find((alert) => alert.id === id)?.emergency;
          if (!current || current.acknowledgedAt !== undefined) return s;
          return {
            ...(!current.resolvedAt && current.incidentId === s.incident?.id
              ? { incident: recordSosResponse(s.incident) }
              : {}),
            alerts: s.alerts.map((a) =>
              a.emergency &&
              (a.id === id ||
                (current.kind === "sos" && current.incidentId &&
                  a.emergency.incidentId === current.incidentId && a.emergency.kind === "sos"))
                ? {
                    ...a,
                    read: true,
                    emergency: {
                      ...a.emergency,
                      acknowledgedAt: Date.now(),
                      acknowledgedBy: s.settings.caregiver,
                    },
                  }
                : a,
            ),
          };
        }),
      checkSosDeadline: () => {
        const s = get();
        const deadline = sosPoliceDeadline(s.incident);
        if (deadline === null || Date.now() < deadline) return;
        const alarm = s.alerts.find((alert) =>
          alert.emergency?.incidentId === s.incident?.id && alert.emergency?.kind === "sos",
        )?.emergency;
        const station = nearestDemoPoliceStation(alarm?.routePosition ?? s.position).name;
        s.event("POLICE", "No caregiver response after repeated SOS holds · Demo", station);
      },
      advanceSosClock: (minutes) => {
        const incident = get().incident;
        if (incident?.stage !== "active" || !incident.sosSafety) return;
        set({
          incident: {
            ...incident,
            sosSafety: {
              ...incident.sosSafety,
              deadline: incident.sosSafety.deadline - minutes * 60_000,
            },
          },
        });
        get().checkSosDeadline();
      },
      falseAlarm: (alertId) => {
        const s = get();
        const incident = s.incident;
        const alarm = s.alerts.find((alert) => alert.emergency && !alert.emergency.resolvedAt);
        if (!incident || incident.stage === "resolved" || alarm?.id !== alertId ||
          alarm.emergency?.incidentId !== incident.id ||
          (alarm.emergency.kind !== "sos" && !incident.sosSafety)) return;
        const time = Date.now();
        set({
          mode: withScenarioPriority(
            s.familyRequest && s.familyRequest.status !== "responded"
              ? "CAREGIVER_HANDOVER"
              : verificationBlockers(s).length || s.checkIn?.stage === "unresolved"
                ? "CHECK_IN"
                : "NORMAL",
            s.signals,
          ),
          reviewedIncident: null,
          incident: { ...recordSosResponse(incident), stage: "resolved", note: "False alarm" },
          alerts: [{
            id: crypto.randomUUID(),
            title: "Caregiver marked SOS as a false alarm · Demo",
            time,
            read: false,
            urgent: false,
          }, ...s.alerts.map((alert) =>
            alert.emergency?.incidentId === incident.id
              ? { ...alert, emergency: {
                  ...alert.emergency,
                  falseAlarm: true,
                  resolvedAt: time,
                  resolvedBy: s.settings.caregiver,
                } }
              : alert,
          )].slice(0, 100),
        });
      },
      resetEmergency: (note = "Caregiver requests incident resolution") =>
        set((s) => {
          if (!s.incident || s.incident.stage === "resolved" || !note.trim())
            return {};
          return {
            mode: "EMERGENCY_SIMULATED",
            incident: {
              ...recordSosResponse(s.incident),
              stage: "awaiting_verification",
              note: note.trim().slice(0, 240),
              requestedAt: Date.now(),
            },
            alerts: [
              {
                id: crypto.randomUUID(),
                title:
                  "Incident resolution requested — verification required; safety not confirmed",
                time: Date.now(),
                read: false,
                urgent: true,
              },
              ...s.alerts,
            ].slice(0, 100),
          };
        }),
      resolveIncident: (id, revision, personConfirmed) => {
        const s = get();
        if (
          !personConfirmed ||
          !s.incident ||
          s.incident.id !== id ||
          s.incident.revision !== revision ||
          s.incident.stage !== "awaiting_verification"
        )
          return false;
        if (!verificationBlockers(s).length)
          return s.verifyIncident(id, revision, true);
        const time = Date.now();
        set({
          mode:
            s.familyRequest && s.familyRequest.status !== "responded"
              ? "CAREGIVER_HANDOVER"
              : "CHECK_IN",
          reviewedIncident: { id, revision },
          incident: {
            ...s.incident,
            stage: "resolved",
            verifiedAt: time,
            verifiedBy: s.settings.caregiver,
            deviceReviewPending: true,
          },
          alerts: [
            {
              id: crypto.randomUUID(),
              title:
                "Incident resolved after caregiver confirmation — device review remains pending",
              time,
              read: false,
              urgent: false,
            },
            ...s.alerts.map((a) =>
              a.emergency?.incidentId === id
                ? {
                    ...a,
                    emergency: {
                      ...a.emergency,
                      resolvedAt: time,
                      resolvedBy: s.settings.caregiver,
                    },
                  }
                : a,
            ),
          ].slice(0, 100),
        });
        return true;
      },
      verifyIncident: (id, revision, personConfirmed) => {
        const s = get();
        if (
          !personConfirmed ||
          !s.incident ||
          s.incident.id !== id ||
          s.incident.revision !== revision ||
          s.incident.stage !== "awaiting_verification" ||
          verificationBlockers(s).length
        )
          return false;
        const time = Date.now();
        set({
          mode:
            s.familyRequest && s.familyRequest.status !== "responded"
              ? "CAREGIVER_HANDOVER"
              : s.checkIn?.stage === "unresolved"
                ? "CHECK_IN"
                : "NORMAL",
          reviewedIncident: null,
          incident: {
            ...s.incident,
            stage: "resolved",
            verifiedAt: time,
            verifiedBy: s.settings.caregiver,
          },
          alerts: [
            {
              id: crypto.randomUUID(),
              title:
                "Incident resolved after explicit caregiver verification — no guarantee of safety",
              time,
              read: false,
              urgent: false,
            },
            ...s.alerts.map((a) =>
              a.emergency?.incidentId === id
                ? {
                    ...a,
                    emergency: {
                      ...a.emergency,
                      resolvedAt: time,
                      resolvedBy: s.settings.caregiver,
                    },
                  }
                : a,
            ),
          ].slice(0, 100),
        });
        return true;
      },
      setAttachment: (attachment) =>
        set((s) => ({
          attachment,
          reviewedIncident: null,
          wearInputs: { ...unknownInputs },
          wearStatus: "unknown",
          worn: false,
          wearObservedAt: null,
          mode:
            s.mode === "EMERGENCY_SIMULATED"
              ? "EMERGENCY_SIMULATED"
              : withScenarioPriority(
                  s.familyRequest && s.familyRequest.status !== "responded"
                    ? "CAREGIVER_HANDOVER"
                    : "CHECK_IN",
                  s.signals,
                ),
          alerts: [
            {
              id: crypto.randomUUID(),
              title:
                "Attachment changed — wear status unknown until new simulated observations",
              time: Date.now(),
              read: false,
              urgent: false,
            },
            ...s.alerts,
          ].slice(0, 100),
        })),
      observeWear: (inputs) =>
        set((s) => {
          const wearStatus = inferWear(s.attachment, inputs, s.connected);
          return {
            reviewedIncident: null,
            wearInputs: { ...inputs },
            wearStatus,
            worn: wearStatus === "likely_worn",
            wearObservedAt: Date.now(),
            mode:
              s.mode === "EMERGENCY_SIMULATED"
                ? s.mode
                : withScenarioPriority(
                    s.familyRequest && s.familyRequest.status !== "responded"
                      ? "CAREGIVER_HANDOVER"
                      : wearStatus !== "likely_worn"
                        ? "CHECK_IN"
                        : s.mode,
                    s.signals,
                  ),
            alerts: [
              {
                id: crypto.randomUUID(),
                title: `Simulated attachment observations: ${wearStatus.replaceAll("_", " ")} — inference, not confirmation`,
                time: Date.now(),
                read: false,
                urgent: wearStatus === "not_worn",
              },
              ...s.alerts,
            ].slice(0, 100),
          };
        }),
      setConnection: (connected) => {
        if (!connected) {
          get().event("DISCONNECT");
          return;
        }
        if (get().connected) return;
        set((s) => ({
          connected: true,
          reviewedIncident: null,
          wearInputs: { ...unknownInputs },
          wearStatus: "unknown",
          worn: false,
          wearObservedAt: null,
          ...(s.queuedCheckIn !== null
            ? {
                mode: "CHECK_IN" as Mode,
                queuedCheckIn: null,
                checkIn: {
                  id: crypto.randomUUID(),
                  stage: "question" as const,
                  repeats: 0,
                  deadline:
                    Date.now() + s.settings.checkInTimeoutSeconds * 1000,
                },
                interactionNote: "",
              }
            : {}),
          alerts: [
            {
              id: crypto.randomUUID(),
              title:
                "Simulated connection restored — fresh wear observations still required",
              time: Date.now(),
              read: false,
              urgent: false,
            },
            ...s.alerts,
          ].slice(0, 100),
        }));
      },
      setSignals: (patch) =>
        set((s) => {
          const signals = { ...s.signals, ...patch };
          signals.gpsConfidence = Math.max(
            0,
            Math.min(
              1,
              Number.isFinite(signals.gpsConfidence)
                ? signals.gpsConfidence
                : 0,
            ),
          );
          for (const key of [
            "deviationMeters",
            "inactiveMinutes",
            "missedCheckIns",
          ] as const)
            signals[key] = Math.max(
              0,
              Number.isFinite(signals[key]) ? signals[key] : 0,
            );
          const findings = evaluateSignals(signals);
          return {
            signals,
            reviewedIncident: null,
            mode:
              s.mode === "EMERGENCY_SIMULATED"
                ? s.mode
                : s.familyRequest && s.familyRequest.status !== "responded"
                  ? "CAREGIVER_HANDOVER"
                  : scenarioMode(signals) || s.mode,
            alerts: [
              ...(s.signals.gpsConfidence !== signals.gpsConfidence
                ? [
                    {
                      id: crypto.randomUUID(),
                      title: `GPS confidence ${signals.gpsConfidence < s.signals.gpsConfidence ? "reduced" : "restored"}: ${Math.round(signals.gpsConfidence * 100)}% — simulated reading; guidance requires confidence of at least 60%`,
                      time: Date.now(),
                      read: false,
                      urgent: false,
                    },
                  ]
                : []),
              ...(findings.length
                ? findings.map((f) => ({
                    id: crypto.randomUUID(),
                    title: f.reason,
                    time: Date.now(),
                    read: false,
                    urgent: f.key === "missed",
                  }))
                : [
                    {
                      id: crypto.randomUUID(),
                      title:
                        "Scenario observations updated — caregiver review still required",
                      time: Date.now(),
                      read: false,
                      urgent: false,
                    },
                  ]),
              ...s.alerts,
            ].slice(0, 100),
          };
        }),
      simulateScenario: (scenario) =>
        get().setSignals(scenarioPresets[scenario]),
      saveCompanionName: (value) => {
        const name = validCompanionName(value);
        if (!name) return false;
        set((s) => ({ settings: { ...s.settings, companionName: name } }));
        return true;
      },
      saveCallFamily: (ids) => {
        const known = new Set(get().familyContacts.map((c) => c.id));
        const chosen = [...new Set(ids)].filter((id) => known.has(id));
        if (!chosen.length) return false;
        set((s) => ({ settings: { ...s.settings, callFamilyIds: chosen } }));
        return true;
      },
      move: () =>
        set((s) =>
          !s.connected ||
          s.wearStatus !== "likely_worn" ||
          s.signals.gpsConfidence < 0.6 ||
          s.mode === "EMERGENCY_SIMULATED"
            ? {}
            : {
                position: Math.min(6, s.position + 1),
                battery: Math.max(0, s.battery - 1),
              },
        ),
      nextLandmark: (expectedId) => {
        const s = get();
        const approved = s.landmarks.filter(navigable);
        if (
          s.mode !== "GUIDED_RETURN" ||
          !s.connected ||
          s.wearStatus !== "likely_worn" ||
          s.signals.gpsConfidence < 0.6 ||
          !approved.length ||
          (expectedId !== undefined &&
            approved[s.guideIndex]?.id !== expectedId)
        )
          return;
        set({
          alerts: [
            {
              id: crypto.randomUUID(),
              title: `Landmark reached: ${approved[s.guideIndex].name} — wearer confirmed recognition`,
              time: Date.now(),
              read: false,
              urgent: false,
            },
            ...s.alerts,
          ].slice(0, 100),
        });
        if (s.guideIndex + 1 >= approved.length) {
          s.event("OKAY");
          set({ position: 6 });
        } else
          set({
            guideIndex: s.guideIndex + 1,
            position: Math.min(6, s.position + 1),
          });
      },
      resetRoute: () => {
        const s = get();
        if (
          s.mode === "EMERGENCY_SIMULATED" ||
          (s.incident && s.incident.stage !== "resolved")
        )
          return;
        set({ position: 0, guideIndex: 0 });
      },
      reset: (options) => {
        const s = get();
        if (
          s.mode === "EMERGENCY_SIMULATED" ||
          (s.incident && s.incident.stage !== "resolved")
        )
          return;
        set({
          ...defaults(),
          ...(options?.preserveContent
            ? { familyContacts: s.familyContacts, gameEdits: s.gameEdits }
            : {}),
          attachment: s.attachment,
          wearInputs: wearPreset(s.attachment, "likely_worn"),
          ...(s.queuedCheckIn !== null
            ? {
                mode: "CHECK_IN" as Mode,
                checkIn: {
                  id: crypto.randomUUID(),
                  stage: "question" as const,
                  repeats: 0,
                  deadline:
                    Date.now() + s.settings.checkInTimeoutSeconds * 1000,
                },
                interactionNote: "",
              }
            : {}),
        });
        resetListeners.forEach((listener) => listener());
      },
      read: (id) =>
        set((s) => {
          const alarm = id ? s.alerts.find((a) => a.id === id)?.emergency : undefined;
          return {
            ...(alarm?.kind === "sos" && !alarm.resolvedAt &&
              alarm.incidentId === s.incident?.id
              ? { incident: recordSosResponse(s.incident) }
              : {}),
            alerts: s.alerts.map((a) =>
              !id || a.id === id ? { ...a, read: true } : a,
            ),
          };
        }),
      saveLandmark: (l) =>
        set((s) =>
          landmarkUpdate(
            s,
            s.landmarks.some((x) => x.id === l.id)
              ? s.landmarks.map((x) => (x.id === l.id ? l : x))
              : [...s.landmarks, l],
          ),
        ),
      deleteLandmark: (id) =>
        set((s) =>
          landmarkUpdate(
            s,
            s.landmarks.filter((l) => l.id !== id),
          ),
        ),
      updateFamilyContact: (id, patch) => {
        const s = get();
        const person = s.familyContacts.find((c) => c.id === id);
        if (!person) return false;
        const name = (patch.name ?? person.name).trim();
        const relation = (patch.relation ?? person.relation).trim();
        const memoryLine =
          patch.memoryLine === undefined
            ? person.memoryLine
            : patch.memoryLine.trim();
        if (!name || name.length > 24 || !relation || relation.length > 32)
          return false;
        if (
          memoryLine !== undefined &&
          memoryLine !== "" &&
          !validWatchLine(memoryLine)
        )
          return false;
        if (
          s.familyContacts.some(
            (c) =>
              c.id !== id && c.name.trim().toLowerCase() === name.toLowerCase(),
          )
        )
          return false;
        const next: FamilyContact = {
          ...person,
          name,
          relation,
          ...(memoryLine === undefined
            ? {}
            : memoryLine === ""
              ? { memoryLine: undefined }
              : { memoryLine }),
          ...(patch.photoId === undefined
            ? {}
            : patch.photoId === null
              ? { photoId: undefined }
              : { photoId: patch.photoId }),
        };
        set({
          familyContacts: s.familyContacts.map((c) =>
            c.id === id ? next : c,
          ),
        });
        return true;
      },
      updateGameCard: (group, id, patch) => {
        const s = get();
        const known =
          group === "places"
            ? ["garden", "bakery", "library", "home"].includes(id)
            : group === "happyPlaces"
              ? ["beach", "bench", "market", "kitchen"].includes(id)
              : false;
        if (
          !known ||
          (patch.memoryLine !== undefined &&
            patch.memoryLine.trim() !== "" &&
            !validWatchLine(patch.memoryLine))
        )
          return false;
        const current = s.gameEdits[group][id] ?? {};
        const next: GameCardEdit = { ...current };
        if (patch.memoryLine !== undefined) {
          const line = patch.memoryLine.trim();
          if (line) next.memoryLine = line;
          else delete next.memoryLine;
        }
        if (patch.photoId !== undefined) {
          if (patch.photoId === null) delete next.photoId;
          else next.photoId = patch.photoId;
        }
        set({
          gameEdits: {
            ...s.gameEdits,
            [group]: { ...s.gameEdits[group], [id]: next },
          },
        });
        return true;
      },
      settingsUpdate: (patch) =>
        set((s) => ({ settings: { ...s.settings, ...patch } })),
      setExperienceMode: (mode, source = "caregiver") =>
        set((s) => ({
          settings: { ...s.settings, experienceMode: mode },
          ...(source === "wearer"
            ? {
                alerts: [
                  {
                    id: crypto.randomUUID(),
                    title: `${s.settings.wearer} changed the watch to ${mode[0].toUpperCase()}${mode.slice(1)} mode`,
                    time: Date.now(),
                    read: false,
                    urgent: false,
                  },
                  ...s.alerts,
                ].slice(0, 100),
              }
            : {}),
        })),
    }),
    {
      name: "wayhome-v1",
      version: 1,
      merge: (persisted, current) => {
        const saved = persisted as Partial<State> | undefined;
        if (!saved) return current;
        const incident =
          saved.incident ??
          (saved.mode === "EMERGENCY_SIMULATED"
            ? { id: crypto.randomUUID(), revision: 1, stage: "active" as const }
            : null);
        return {
          ...current,
          ...saved,
          mode:
            saved?.incident && saved.incident.stage !== "resolved"
              ? "EMERGENCY_SIMULATED"
              : saved?.mode === "EMERGENCY_SIMULATED"
                ? "EMERGENCY_SIMULATED"
                : saved?.mode === "NORMAL" &&
                    (!saved.wearInputs ||
                      inferWear(
                        saved.attachment ?? "wristwatch",
                        saved.wearInputs,
                        saved.connected ?? true,
                      ) !== "likely_worn")
                  ? "CHECK_IN"
                  : (saved?.mode ?? current.mode),
          signals: { ...clearSignals, ...saved?.signals },
          incident,
          alerts: (saved.alerts ?? current.alerts).map((a) =>
            incident &&
            incident.stage !== "resolved" &&
            a.emergency &&
            !a.emergency.incidentId &&
            !a.emergency.resolvedAt
              ? { ...a, emergency: { ...a.emergency, incidentId: incident.id } }
              : a,
          ),
          gameEdits: {
            places: {
              ...current.gameEdits.places,
              ...(saved.gameEdits?.places ?? {}),
            },
            happyPlaces: {
              ...current.gameEdits.happyPlaces,
              ...(saved.gameEdits?.happyPlaces ?? {}),
            },
          },
          wearInputs: saved?.wearInputs ?? { ...unknownInputs },
          wearStatus: saved?.wearInputs
            ? inferWear(
                saved.attachment ?? "wristwatch",
                saved.wearInputs,
                saved.connected ?? true,
              )
            : "unknown",
          worn: saved?.wearInputs
            ? inferWear(
                saved.attachment ?? "wristwatch",
                saved.wearInputs,
                saved.connected ?? true,
              ) === "likely_worn"
            : false,
          settings: {
            ...current.settings,
            ...saved?.settings,
            experienceMode: ["normal", "focus", "dialogue"].includes(
              saved?.settings?.experienceMode ?? "",
            )
              ? (saved!.settings!.experienceMode as Settings["experienceMode"])
              : "normal",
            companionName:
              validCompanionName(saved?.settings?.companionName ?? "") ??
              DEFAULT_COMPANION_NAME,
            callFamilyIds: Array.isArray(saved?.settings?.callFamilyIds)
              ? saved!.settings!.callFamilyIds.filter(
                  (id): id is string => typeof id === "string",
                )
              : current.settings.callFamilyIds,
          },
        };
      },
    },
  ),
);
// Persisted updates also keep separate Companion and Caregiver browser tabs in sync.
if (typeof window !== "undefined")
  window.addEventListener("storage", (e) => {
    if (e.key === "wayhome-v1") void useStore.persist.rehydrate();
  });

/** The person the current family request is for (or the first contact). */
export function requestContact(s: {
  familyContacts: FamilyContact[];
  familyRequest: FamilyRequest | null;
}): FamilyContact | undefined {
  const id = s.familyRequest?.contactId;
  return id ? s.familyContacts.find((c) => c.id === id) : undefined;
}

/**
 * Family faces shown on the watch Call screen. Caregiver setup can narrow the
 * list; an empty or stale selection falls back to the built-in first three.
 */
export function callableFamily(s: {
  familyContacts: FamilyContact[];
  settings: { callFamilyIds?: string[] };
}): FamilyContact[] {
  const ids = s.settings.callFamilyIds ?? [];
  const picked = ids
    .map((id) => s.familyContacts.find((c) => c.id === id))
    .filter((c): c is FamilyContact => !!c);
  return (picked.length ? picked : s.familyContacts).slice(0, 3);
}

/** Call lane C2: how long the watch rings before "No answer". */
export const CALL_RING_MS = 25_000;

/** Who to suggest after a missed call: the next person in the family list. */
export function nextContact(s: {
  familyContacts: FamilyContact[];
  familyRequest: FamilyRequest | null;
}): FamilyContact | undefined {
  const list = s.familyContacts;
  if (!list.length) return undefined;
  const i = list.findIndex((c) => c.id === s.familyRequest?.contactId);
  return list[(i + 1) % list.length];
}
