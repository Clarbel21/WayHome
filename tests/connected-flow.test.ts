import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { useConnection, remoteCallHold } from "../src/connected/session";
import { useStore } from "../src/store";
import { useTheatre } from "../src/presentation/theatre";
import {
  usePresentation,
  nextPresentation,
  presentationSlides,
  scriptCallKey,
} from "../src/presentation/presentationFlow";
import {
  useVoicePreferences,
  useVoiceSession,
  prepareStoryPlaces,
} from "../src/presentation/voiceModel";
import { useZone } from "../src/zone/store";
beforeEach(() => {
  vi.useFakeTimers();
  useConnection.setState(useConnection.getInitialState(), true);
  useStore.setState(useStore.getInitialState(), true);
  useTheatre.setState(useTheatre.getInitialState(), true);
  usePresentation.setState(usePresentation.getInitialState(), true);
  useVoiceSession.setState(useVoiceSession.getInitialState(), true);
  useZone.getState().reset();
  prepareStoryPlaces();
  useVoicePreferences.setState({
    routeIds: ["garden", "home"],
    inputMode: "theatre",
    voiceEnabled: true,
  });
});
afterEach(() => {
  useConnection.setState(useConnection.getInitialState(), true);
  vi.clearAllTimers();
  vi.useRealTimers();
});
it("a paired phone answers the stage call before the police scene without creating an SOS", () => {
  while (presentationSlides()[usePresentation.getState().index].id !== "call")
    expect(nextPresentation()).toBe(true);
  const key = scriptCallKey();
  useConnection.setState({
    credentials: {
      id: "test",
      token: "test",
      role: "presenter",
      service: "https://demo.example",
    },
    status: "online",
    snapshot: {
      id: "test",
      revision: 1,
      presenterOnline: true,
      phoneOnline: true,
      ended: false,
      expiresAt: Date.now() + 60000,
      slide: { id: "sos", title: "SOS", index: 8, total: 16 },
      incident: { key: null, active: false },
      call: {
        id: "call",
        incidentKey: key,
        kind: "script",
        status: "ringing",
        answeredAt: null,
      },
      activity: [],
    },
  });
  vi.advanceTimersByTime(4000);
  expect(nextPresentation()).toBe(false);
  expect(remoteCallHold(key)).toContain("answer");
  const snapshot = useConnection.getState().snapshot!;
  useConnection.setState({
    snapshot: {
      ...snapshot,
      call: { ...snapshot.call!, status: "answered", answeredAt: Date.now() },
    },
  });
  expect(nextPresentation()).toBe(true);
  expect(useStore.getState().incident).toBeNull();
});
it("an old answer, disconnected phone or ended session cannot satisfy the remote call gate", () => {
  useConnection.setState({
    credentials: {
      id: "x",
      token: "x",
      role: "presenter",
      service: "https://demo.example",
    },
    status: "online",
    snapshot: {
      id: "x",
      revision: 2,
      expiresAt: 999,
      ended: false,
      presenterOnline: true,
      phoneOnline: true,
      slide: { id: "sos", title: "SOS", index: 8, total: 16 },
      incident: { key: "new", active: true },
      call: {
        id: "old",
        incidentKey: "old",
        status: "answered",
        answeredAt: 1,
      },
      activity: [],
    },
  });
  expect(remoteCallHold("new")).not.toBeNull();
  useConnection.setState({ status: "reconnecting" });
  expect(remoteCallHold("old")).toContain("reconnect");
  useConnection.setState({ status: "ended" });
  expect(remoteCallHold("old")).toContain("ended");
});
