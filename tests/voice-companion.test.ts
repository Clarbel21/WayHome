import { beforeEach, describe, expect, it } from "vitest";
import { useStore } from "../src/store";
import {
  useVoiceSession,
  useVoicePreferences,
  interpretVoice,
  navigationGate,
  syncVoiceContext,
  shortPress,
  receiveVoice,
  showLandmark,
  landmarkLoaded,
  landmarkFailed,
  confirmLandmark,
  nextSupportBeat,
  currentLandmark,
  prepareChurch,
  CHURCH_ID,
} from "../src/presentation/voiceModel";
const core = () => useStore.getState();
const voice = () => useVoiceSession.getState();
beforeEach(() => {
  useStore.setState(useStore.getInitialState());
  useVoiceSession.setState(useVoiceSession.getInitialState(), true);
  useVoicePreferences.setState({
    voiceEnabled: true,
    routeIds: ["garden", "home"],
  });
  syncVoiceContext();
});
function sos() {
  core().event("SOS");
  syncVoiceContext();
}
function picture() {
  showLandmark();
  landmarkLoaded(voice().photoEpoch);
}

describe("spoken intent, including negation and ambiguity", () => {
  it.each([
    "I'm not okay",
    "I am not feeling okay",
    "I don't feel well",
    "yes, I'm not okay",
    "I got lost",
    "help me",
    "I can't find my way",
    "I'm not lost but I need help",
  ])("requests SOS for %s", (line) => {
    expect(interpretVoice(line, "check-in")).toBe("help");
  });
  it.each([
    "I'm not lost",
    "I don't need help",
    "there is no emergency",
    "not confused",
  ])("doesn't request SOS for %s", (line) => {
    expect(interpretVoice(line, "chat")).toBe("other");
  });
  it("keeps no and yes contextual and rejects word fragments", () => {
    expect(interpretVoice("no", "check-in")).toBe("help");
    expect(interpretVoice("no", "landmark")).toBe("no");
    expect(interpretVoice("I cannot see it", "landmark")).toBe("no");
    expect(interpretVoice("yes", "landmark")).toBe("yes");
    expect(interpretVoice("yesterday", "landmark")).toBe("other");
  });
});

describe("one-button voice support and the incident authority", () => {
  it("short press starts chat; a spoken request activates one core SOS", () => {
    shortPress();
    expect(voice().phase).toBe("chat");
    expect(core().incident).toBeNull();
    receiveVoice("I'm lost");
    expect(core().mode).toBe("EMERGENCY_SIMULATED");
    expect(
      core().alerts.filter((a) => a.emergency?.kind === "sos"),
    ).toHaveLength(1);
    expect(voice().phase).toBe("calming");
  });
  it("a negative feeling answer records help before SOS, an okay answer never resolves an incident", () => {
    core().event("CHECK");
    syncVoiceContext();
    receiveVoice("no");
    expect(core().checkInHistory[0].response).toBe("help");
    expect(core().incident?.stage).toBe("active");
    receiveVoice("yes");
    expect(core().incident?.stage).toBe("active");
  });
  it("an affirmative check-in uses the existing response and preserves its history", () => {
    core().event("CHECK");
    syncVoiceContext();
    receiveVoice("I'm okay");
    expect(core().checkInHistory[0].response).toBe("okay");
    expect(core().incident).toBeNull();
    expect(voice().phase).toBe("idle");
  });
  it("uncertain recognition cannot initiate SOS or confirm a picture", () => {
    shortPress();
    receiveVoice("I'm lost", 0.2);
    expect(core().incident).toBeNull();
    sos();
    picture();
    receiveVoice("yes", Number.NaN);
    expect(voice().confirmed).toHaveLength(0);
  });
  it("recognition logs once, leaves SOS and device readings intact, and doesn't move the map", () => {
    sos();
    picture();
    const before = core();
    expect(confirmLandmark("button")).toBe(true);
    expect(confirmLandmark("voice")).toBe(false);
    expect(core().incident).toEqual(before.incident);
    expect(core().position).toBe(before.position);
    expect(core().wearInputs).toEqual(before.wearInputs);
    expect(
      core().alerts.filter((a) => a.title.startsWith("Voice companion:")),
    ).toHaveLength(1);
    expect(voice().line).toContain("walk toward the green garden gate");
  });
  it("needs the displayed image to load and never silently accepts a failed image", () => {
    sos();
    showLandmark();
    expect(confirmLandmark("button")).toBe(false);
    landmarkFailed(voice().photoEpoch);
    expect(voice().phase).toBe("waiting");
    expect(confirmLandmark("voice")).toBe(false);
    expect(core().incident?.stage).toBe("active");
  });
  it("no recognition stops directions, and a short press can show the same place again", () => {
    sos();
    picture();
    receiveVoice("no");
    expect(voice().phase).toBe("waiting");
    expect(voice().index).toBe(0);
    shortPress();
    expect(voice().phase).toBe("landmark");
    expect(currentLandmark()?.id).toBe("garden");
  });
  it("a new SOS invalidates the pending picture and old load callback", () => {
    sos();
    showLandmark();
    const epoch = voice().photoEpoch;
    core().event("SOS");
    syncVoiceContext();
    landmarkLoaded(epoch);
    expect(voice().phase).toBe("calming");
    expect(confirmLandmark("button")).toBe(false);
  });
  it.each(["approval", "photo", "instruction", "delete"])(
    "pauses if a route's %s changes, rather than skipping the target",
    (kind) => {
      sos();
      picture();
      const target = currentLandmark()!;
      if (kind === "delete") core().deleteLandmark(target.id);
      else
        core().saveLandmark({
          ...target,
          ...(kind === "approval"
            ? { approved: false }
            : kind === "photo"
              ? { photo: "different.png" }
              : { instruction: "Different direction" }),
        });
      expect(confirmLandmark("button")).toBe(false);
      expect(voice().index).toBe(0);
      expect(voice().phase).toBe("waiting");
    },
  );
  it.each(["connection", "wear", "gps", "nonfinite"])(
    "stops navigation for uncertain %s without repairing readings",
    (kind) => {
      sos();
      picture();
      if (kind === "connection") core().setConnection(false);
      if (kind === "wear")
        core().observeWear({ ...core().wearInputs, contact: "unknown" });
      if (kind === "gps") core().setSignals({ gpsConfidence: 0.2 });
      if (kind === "nonfinite")
        useStore.setState({
          signals: { ...core().signals, gpsConfidence: Number.NaN },
        });
      expect(navigationGate(core())).not.toBeNull();
      expect(confirmLandmark("voice")).toBe(false);
      expect(core().incident?.stage).toBe("active");
    },
  );
  it("route completion keeps SOS active and asks for explicit caregiver review", () => {
    sos();
    picture();
    confirmLandmark("voice");
    nextSupportBeat();
    landmarkLoaded(voice().photoEpoch);
    confirmLandmark("button");
    nextSupportBeat();
    expect(voice().phase).toBe("complete");
    expect(core().incident?.stage).toBe("active");
    expect(core().mode).toBe("EMERGENCY_SIMULATED");
  });
  it("new church media is a draft and cannot become a navigation target without approval", () => {
    prepareChurch();
    expect(core().landmarks.find((l) => l.id === CHURCH_ID)?.approved).toBe(
      false,
    );
    useVoicePreferences.setState({ routeIds: [CHURCH_ID] });
    sos();
    showLandmark();
    expect(voice().phase).toBe("waiting");
    expect(voice().photoReady).toBe(false);
  });
});
